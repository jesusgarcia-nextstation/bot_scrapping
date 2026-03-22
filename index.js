import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import fs from 'fs/promises';
import ora from 'ora';
import https from 'https';
import http from 'http';

/**
 * Función de utilidad para hacer requests HTTP/HTTPS
 * @param {string} url - URL a fetchear
 * @param {object} options - Opciones adicionales
 * @returns {Promise<string>} - Respuesta como string
 */
function httpGet(url, options = {}, redirectCount = 0) {
    return new Promise((resolve, reject) => {
        if (redirectCount > 5) {
            reject(new Error('Too many redirects'));
            return;
        }
        
        const client = url.startsWith('https') ? https : http;
        
        const requestOptions = {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'application/json, text/csv, */*',
                'Accept-Language': 'en-US,en;q=0.9',
                ...options.headers
            },
            timeout: 20000,
            ...options
        };

        const req = client.request(url, requestOptions, (res) => {
            // Handle redirects
            if ((res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 307 || res.statusCode === 308) && res.headers.location) {
                const newUrl = new URL(res.headers.location, url).href;
                console.log(`Redirect to: ${newUrl}`);
                httpGet(newUrl, options, redirectCount + 1).then(resolve).catch(reject);
                return;
            }
            
            if (res.statusCode !== 200) {
                reject(new Error(`HTTP ${res.statusCode}`));
                return;
            }

            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve(data));
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Request timeout'));
        });
        
        req.end();
    });
}

/**
 * Parsea CSV a array de objetos
 * @param {string} csv - Contenido CSV
 * @returns {Array} - Array de objetos
 */
function parseCSV(csv) {
    const lines = csv.trim().split('\n');
    if (lines.length < 2) return [];
    
    const headers = lines[0].split(',').map(h => h.replace(/"/g, '').trim());
    
    return lines.slice(1).map(line => {
        const values = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
        const obj = {};
        headers.forEach((header, i) => {
            let value = values[i]?.replace(/^"|"$/g, '').trim() || '';
            obj[header] = value;
        });
        return obj;
    });
}

/**
 * Función para hacer scraping con Playwright
 * @param {object} context - Contexto del browser
 * @param {object} source - Fuente a scrapeear
 * @returns {Promise<Array|object>} - Datos extraídos
 */
async function scrapeWithPlaywright(context, source) {
    const page = await context.newPage();
    
    try {
        // Navigation rápido
        const response = await page.goto(source.url, {
            waitUntil: 'domcontentloaded',
            timeout: 60000
        });
        
        if (response && !response.ok()) {
            throw new Error(`HTTP ${response.status()}`);
        }
        
        // Esperar para que cargue JS
        await new Promise(r => setTimeout(r, 10000));
        console.log(`[${source.sport}] ${source.category} - Espera completada`);
        
        // Buscar tabla
        const tableCount = await page.locator('table').count();
        console.log(`[${source.sport}] ${source.category} - Encontradas ${tableCount} tablas`);
        const results = await page.evaluate((src) => {
            const selector = src.tableSelector || 'table';
            console.log(`Buscando tabla con selector: ${selector}`);
            let table = document.querySelector(selector);
            
            // Buscar la tabla principal
            if (!table) {
                console.log('Tabla no encontrada con selector, buscando la más grande');
                const tables = document.querySelectorAll('table');
                let maxRows = 0;
                for (const t of tables) {
                    const rowCount = t.querySelectorAll('tr').length;
                    if (rowCount > maxRows) {
                        maxRows = rowCount;
                        table = t;
                    }
                }
                if (!table) {
                    console.log('Ninguna tabla encontrada');
                    return { error: 'No table found', headers: [], data: [] };
                }
            }

            // Función para limpiar texto
            const cleanText = (h) => h.replace(/\s+/g, ' ').trim();

            // Extraer headers
            let headers = [];
            const thead = table.querySelector('thead');
            if (thead) {
                headers = Array.from(thead.querySelectorAll('th')).map(th => cleanText(th.innerText));
            }
            if (headers.length === 0) {
                const firstRow = table.querySelector('tr');
                if (firstRow) {
                    headers = Array.from(firstRow.querySelectorAll('th, td')).map(c => cleanText(c.innerText));
                }
            }
            // Si no headers, crear genéricos
            if (headers.length === 0) {
                const firstRowCells = table.querySelector('tr')?.querySelectorAll('td, th').length || 0;
                headers = Array.from({ length: firstRowCells }, (_, i) => `Columna ${i + 1}`);
            }

            // Extraer todas las filas de datos
            const allRows = Array.from(table.querySelectorAll('tr')).slice(headers.length > 0 ? 1 : 0); // Saltar header si existe
            const data = [];
            for (const row of allRows) {
                const cells = Array.from(row.querySelectorAll('td, th'));
                if (cells.length === 0) continue;
                const entry = {};
                headers.forEach((header, i) => {
                    entry[header] = cleanText(cells[i]?.innerText || '');
                });
                // Incluir si tiene algún dato
                if (Object.values(entry).some(v => v.length > 0)) {
                    data.push(entry);
                }
            }

            return {
                headers,
                data: data.slice(0, 100) // Limitar
            };
        }, source);

        console.log(`[${source.sport}] ${source.category}: ${results.headers.length} headers, ${results.data?.length || 0} filas extraídas`);
        console.log('Headers:', results.headers);
        console.log('Data sample:', results.data?.slice(0, 3));

        // Esperar para que se vea el resultado
        await page.waitForTimeout(5000);
        await page.close();
        await context.close();
        return results.data || [];
        
    } catch (error) {
        await page.close();
        throw error;
    }
}

/**
 * Fetch desde API JSON
 * @param {object} source - Fuente con configuración API
 * @returns {Promise<Array|object>} - Datos de la API
 */
async function fetchApi(source, browser = null) {
    try {
        const data = await httpGet(source.url, { headers: source.headers });
        const json = JSON.parse(data);
        
        // Navegar por el path de datos
        let result = json;
        if (source.dataPath) {
            const paths = source.dataPath.split('.');
            for (const p of paths) {
                result = result?.[p];
            }
        }
        
        // Si es NHL API y necesitamos extraer goalies
        if (source.extractGoalies && Array.isArray(result)) {
            const goalies = [];
            for (const game of result) {
                if (game.homeTeam && game.awayTeam) {
                    // Extraer información de los games
                    goalies.push({
                        gameId: game.id,
                        homeTeam: game.homeTeam?.abbrev,
                        awayTeam: game.awayTeam?.abbrev,
                        homeStarters: game.homeTeam?.starters || [],
                        awayStarters: game.awayTeam?.starters || []
                    });
                }
            }
            return goalies;
        }
        
        // Transformar datos de NBA API (formato rowSet)
        if (Array.isArray(result) && result.length > 0 && Array.isArray(result[0])) {
            // NBA API usa rowSet como array de arrays
            const headers = result[0] || [];
            const dataRows = result.slice(1) || [];
            
            return dataRows.map(row => {
                const entry = {};
                source.datos.forEach((dato, i) => {
                    const headerIndex = headers.findIndex(h => 
                        h?.toLowerCase().includes(dato.toLowerCase().replace('_', ''))
                    );
                    if (headerIndex !== -1) {
                        entry[dato] = row[headerIndex];
                    }
                });
                return entry;
            }).filter(e => Object.keys(e).length > 0);
        }
        
        return Array.isArray(result) ? result : [result];
        
    } catch (error) {
        console.error(`[${source.sport}] ${source.category} API error:`, error.message);
        
        // Si hay browser disponible, intentar con Playwright como fallback
        if (browser) {
            console.log(`[${source.sport}] ${source.category} - Intentando con Playwright...`);
            return await fetchApiWithPlaywright(browser, source);
        }
        
        throw error;
    }
}

/**
 * Fallback: hacer request a API usando Playwright
 * @param {object} browser - Instancia del browser
 * @param {object} source - Fuente a procesar
 * @returns {Promise<Array>} - Datos extraídos
 */
async function fetchApiWithPlaywright(browser, source) {
    const page = await browser.newPage();
    
    try {
        await page.setExtraHTTPHeaders(source.headers || {});
        await page.goto(source.url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(2000);
        
        // Evaluar la respuesta
        const result = await page.evaluate(() => {
            // Intentar obtener el contenido JSON
            const pre = document.querySelector('pre');
            if (pre) {
                try {
                    return JSON.parse(pre.textContent);
                } catch (e) {
                    return pre.textContent;
                }
            }
            
            // Si no hay pre, intentar con window.__INITIAL_STATE__ u otras variables
            for (const key of Object.keys(window)) {
                if (key.includes('INITIAL') || key.includes('DATA') || key.includes('STATE')) {
                    try {
                        return window[key];
                    } catch (e) {}
                }
            }
            
            return { error: 'No se pudo parsear respuesta' };
        });
        
        // Procesar resultado
        if (result && !result.error) {
            let data = result;
            if (source.dataPath) {
                const paths = source.dataPath.split('.');
                for (const p of paths) {
                    data = data?.[p];
                }
            }
            
            if (Array.isArray(data) && data.length > 0) {
                return data;
            }
        }
        
        throw new Error('Playwright fallback failed');
        
    } finally {
        await page.close();
    }
}

/**
 * Fetch CSV desde URL
 * @param {object} source - Fuente CSV
 * @returns {Promise<Array>} - Datos parseados
 */
async function fetchCsv(source) {
    try {
        const data = await httpGet(source.url);
        const parsed = parseCSV(data);
        
        // Mapear a los campos deseados
        return parsed.map(row => {
            const entry = {};
            source.datos.forEach(dato => {
                // Buscar coincidencia flexible
                const key = Object.keys(row).find(k => 
                    k.toLowerCase() === dato.toLowerCase() ||
                    k.toLowerCase().includes(dato.toLowerCase())
                );
                entry[dato] = key ? row[key] : '';
            });
            return entry;
        }).slice(0, 50); // Limitar resultados
    } catch (error) {
        console.error(`[${source.sport}] ${source.category} CSV error:`, error.message);
        throw error;
    }
}

/**
 * Función principal de scraping
 * @param {object} browser - Instancia del browser
 * @param {object} source - Fuente a procesar
 * @returns {Promise<Array|object>} - Datos extraídos
 */
async function scrapeSource(browser, source) {
    const maxRetries = 3;
    let lastError = null;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            switch (source.type) {
                case 'api':
                    // Pasar browser para fallback
                    return await fetchApi(source, browser);
                    
                case 'csv_url':
                    return await fetchCsv(source);
                    
                case 'html':
                    const context = await browser.newContext({
                        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    });
                    return await scrapeWithPlaywright(context, source);
                    
                default:
                    throw new Error(`Unknown type: ${source.type}`);
            }
        } catch (error) {
            lastError = error;
            console.log(`[${source.sport}] ${source.category} - Intento ${attempt} falló: ${error.message}`);
            await new Promise(r => setTimeout(r, 2000 * attempt));
        }
    }
    
    return { error: `Failed after ${maxRetries} attempts: ${lastError?.message}` };
}

/**
 * Función principal del programa
 */
async function main() {
    const spinner = ora('🛠️ Cargando fuentes desde sources.json...').start();
    
    try {
        // Cargar configuración
        const sourcesRaw = await fs.readFile('./sources.json', 'utf-8');
        const sportsSources = JSON.parse(sourcesRaw);
        
        // Inicializar browser con stealth
        chromium.use(StealthPlugin());
        
        const browser = await chromium.launch({
            headless: false,
            executablePath: '/usr/bin/brave',
            slowMo: 1000,
            args: [
                '--disable-dev-shm-usage',
                '--no-sandbox',
                '--disable-setuid-sandbox'
            ]
        });

        spinner.succeed('✅ Browser iniciado');
        
        const finalData = { 
            timestamp: new Date().toISOString(), 
            sports: {},
            errors: [],
            summary: {
                total: sportsSources.length,
                success: 0,
                failed: 0
            }
        };

        // Procesar cada fuente
        for (const source of sportsSources) {
            spinner.start(`📡 ${source.sport} - ${source.category}...`);
            
            try {
                const result = await scrapeSource(browser, source);
                
                if (result && result.error) {
                    finalData.errors.push({
                        source: `${source.sport}_${source.category}`,
                        error: result.error
                    });
                    finalData.summary.failed++;
                } else if (Array.isArray(result) && result.length > 0) {
                    finalData.sports[`${source.sport}_${source.category}`] = result;
                    finalData.summary.success++;
                    spinner.succeed(`✅ ${source.sport} - ${source.category}: ${result.length} datos`);
                } else {
                    finalData.errors.push({
                        source: `${source.sport}_${source.category}`,
                        error: 'No data extracted'
                    });
                    finalData.summary.failed++;
                    spinner.warn(`⚠️ ${source.sport} - ${source.category}: Sin datos`);
                }
            } catch (error) {
                finalData.errors.push({
                    source: `${source.sport}_${source.category}`,
                    error: error.message
                });
                finalData.summary.failed++;
                spinner.fail(`❌ ${source.sport} - ${source.category}: ${error.message}`);
            }
        }

        // Guardar resultados
        await fs.writeFile('stats_hoy.json', JSON.stringify(finalData, null, 2));
        await browser.close();
        
        // Resumen final
        spinner.succeed(`
🎉 Extracción completada
   ✅ Exitosos: ${finalData.summary.success}
   ❌ Fallidos: ${finalData.summary.failed}
   📁 Guardado en: stats_hoy.json
        `);
        
    } catch (err) {
        spinner.fail(`❌ Error crítico: ${err.message}`);
        console.error(err);
    }
}

// Ejecutar
main();
