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
    let page;
    try {
        page = await context.newPage();

        // Navigation rápido
        const response = await page.goto(source.url, {
            waitUntil: 'domcontentloaded',
            timeout: 60000
        });

        if (response && !response.ok()) {
            throw new Error(`HTTP ${response.status()}`);
        }

        // Esperar para que cargue JS - optimizado según tipo de fuente
        const waitTime = source.category === 'nhl-lineups' ? 12000 :
                        source.category === 'odds-las-vegas' ? 10000 :
                        source.category === 'public-betting' ? 8000 : 5000;
        await new Promise(r => setTimeout(r, waitTime));
        console.log(`[${source.sport}] ${source.category} - Espera completada (${waitTime}ms)`);

        // Buscar tabla
        const tableCount = await page.locator('table').count();
        console.log(`[${source.sport}] ${source.category} - Encontradas ${tableCount} tablas`);
        const results = await page.evaluate((src) => {
            // Special handling for NHL lineups (div-based structure)
            if (src.category === 'nhl-lineups') {
                const lineupBoxes = document.querySelectorAll('.lineup__box');
                const data = [];

                for (const box of lineupBoxes) {
                    const teamsText = box.querySelector('.lineup__teams')?.textContent?.trim();
                    const teamLines = teamsText?.split('\n').map(t => t.trim()).filter(t => t) || [];
                    const homeTeam = teamLines[0] || '';
                    const awayTeam = teamLines[teamLines.length - 1] || '';

                    const goalies = Array.from(box.querySelectorAll('.lineup__player-highlight')).map(p => ({
                        name: p.querySelector('a')?.textContent?.trim(),
                        team: homeTeam,
                        position: 'G'
                    }));

                    const players = Array.from(box.querySelectorAll('.lineup__player')).map(p => ({
                        name: p.querySelector('a')?.textContent?.trim(),
                        position: p.querySelector('.lineup__pos')?.textContent?.trim(),
                        team: awayTeam
                    }));

                    if (homeTeam && awayTeam) {
                        data.push({
                            homeTeam,
                            awayTeam,
                            goalies,
                            players: players.slice(0, 20) // Limit for performance
                        });
                    }
                }

                return {
                    headers: ['homeTeam', 'awayTeam', 'goalies', 'players'],
                    data
                };
            }

            // Special handling for NHL public betting from Action Network
            if (src.category === 'public-betting') {
                const tables = document.querySelectorAll('table');

                if (tables.length === 0) {
                    return { debug: 'No tables found for public-betting', error: 'No tables found', headers: [], data: [] };
                }

                const bettingTable = tables[0]; // First table contains public betting data
                const rows = Array.from(bettingTable.querySelectorAll('tbody tr'));

                const data = [];

                // Process rows to extract public betting data
                for (let i = 0; i < rows.length; i++) {
                    const row = rows[i];
                    const cells = Array.from(row.querySelectorAll('td'));

                    if (cells.length >= 7) {
                        const scheduled = cells[0]?.textContent?.trim() || '';
                        const open = cells[1]?.textContent?.trim() || '';
                        const bestOdds = cells[2]?.textContent?.trim() || '';
                        const betsPercent = cells[3]?.textContent?.trim() || '';
                        const moneyPercent = cells[4]?.textContent?.trim() || '';
                        const diff = cells[5]?.textContent?.trim() || '';
                        const totalBets = cells[6]?.textContent?.trim() || '';

                        // Extract team information from scheduled text
                        let homeTeam = '', awayTeam = '', gameTime = '';

                        // Parse scheduled text like "11:00 PM Blue JacketsCBJ31IslandersNYI32"
                        const timeMatch = scheduled.match(/^(\d{1,2}:\d{2} (?:AM|PM)|END \w+|Final(?: - \w+)?|(?:\w+ \d+:\d+\w+))/);
                        if (timeMatch) {
                            gameTime = timeMatch[1];
                            const teamsPart = scheduled.replace(timeMatch[0], '').trim();

                            // Try to extract team abbreviations (usually 3 letters followed by number)
                            const teamMatches = teamsPart.match(/([A-Z]{2,3})\d+/g);
                            if (teamMatches && teamMatches.length >= 2) {
                                awayTeam = teamMatches[0].replace(/\d+/, '');
                                homeTeam = teamMatches[1].replace(/\d+/, '');
                            }
                        }

                        // Clean up percentages (remove CSS classes and HTML)
                        const cleanBetsPercent = betsPercent.replace(/Right Arrow/g, '').replace(/\.css-[a-z0-9]+\{[^}]*\}/g, '').replace(/%/g, '').trim();
                        const cleanMoneyPercent = moneyPercent.replace(/Right Arrow/g, '').replace(/\.css-[a-z0-9]+\{[^}]*\}/g, '').replace(/%/g, '').trim();

                        // Extract actual percentages
                        const betsMatch = cleanBetsPercent.match(/(\d+).*?(\d+)/);
                        const moneyMatch = cleanMoneyPercent.match(/(\d+).*?(\d+)/);

                        const dataEntry = {
                            'Game Time': gameTime,
                            'Away Team': awayTeam,
                            'Home Team': homeTeam,
                            'Open Line': open,
                            'Best Odds': bestOdds,
                            'Bets % Away': betsMatch ? betsMatch[1] : '',
                            'Bets % Home': betsMatch ? betsMatch[2] : '',
                            'Money % Away': moneyMatch ? moneyMatch[1] : '',
                            'Money % Home': moneyMatch ? moneyMatch[2] : '',
                            'Difference': diff,
                            'Total Bets': totalBets.replace(/,/g, '')
                        };

                        // Only include if we have meaningful data
                        if (awayTeam && homeTeam) {
                            data.push(dataEntry);
                        }
                    }
                }

                return {
                    headers: ['Game Time', 'Away Team', 'Home Team', 'Open Line', 'Best Odds', 'Bets % Away', 'Bets % Home', 'Money % Away', 'Money % Home', 'Difference', 'Total Bets'],
                    data: data.slice(0, 50) // Limit to reasonable number
                };
            }

            // Default table scraper
            const selector = src.tableSelector || 'table';
            let table = document.querySelector(selector);

            // Buscar la tabla principal
            if (!table) {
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
                data: data.slice(0, 100), // Limitar
                debug: `Used general table scraper for ${src.category}`
            };
        }, source);

        if (results.debug) {
            console.log(`[${source.sport}] ${source.category} DEBUG: ${results.debug}`);
        } else {
            console.log(`[${source.sport}] ${source.category} DEBUG: No debug info returned`);
        }

        console.log(`[${source.sport}] ${source.category}: ${results.data?.length || 0} filas extraídas`);

        // Close page immediately after extraction
        await page.close();
        return results.data || [];
        
    } catch (error) {
        console.error(`[${source.sport}] ${source.category} - Error: ${error.message}`);
        if (page) {
            await page.close();
        }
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
    const maxRetries = 2;
    let lastError = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        let context = null;
        try {
            switch (source.type) {
                case 'api':
                    return await fetchApi(source, browser);

                case 'csv_url':
                    return await fetchCsv(source);

                case 'html':
                    context = await browser.newContext({
                        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    });

                    // Special handling for Lineups_Status - need longer wait
                    if (source.category === 'Lineups_Status') {
                        // Override wait time for this specific source
                        source.waitTime = 15000;
                    }

                    const result = await scrapeWithPlaywright(context, source);
                    await context.close();
                    return result;

                default:
                    throw new Error(`Unknown type: ${source.type}`);
            }
        } catch (error) {
            lastError = error;
            console.log(`[${source.sport}] ${source.category} - Intento ${attempt} falló: ${error.message}`);

            // Close context if it was created
            if (context) {
                try {
                    await context.close();
                } catch (e) {
                    // Ignore close errors
                }
            }

            await new Promise(r => setTimeout(r, 1000 * attempt));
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

            let browser = null;
            try {
                // Launch browser for each source for stability
                browser = await chromium.launch({
                    headless: false,
                    executablePath: '/usr/bin/brave',
                    slowMo: 500,
                    args: [
                        '--disable-dev-shm-usage',
                        '--no-sandbox'
                    ]
                });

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

                // Close browser after each source
                if (browser) {
                    try {
                        await browser.close();
                    } catch (e) {
                        // Ignore close errors
                    }
                }
            } catch (error) {
                finalData.errors.push({
                    source: `${source.sport}_${source.category}`,
                    error: error.message
                });
                finalData.summary.failed++;
                spinner.fail(`❌ ${source.sport} - ${source.category}: ${error.message}`);

                // Close browser on error too
                if (browser) {
                    try {
                        await browser.close();
                    } catch (e) {
                        // Ignore close errors
                    }
                }
            }

            // Delay between sources
            await new Promise(r => setTimeout(r, 3000));
        }

        // Guardar resultados
        await fs.writeFile('stats_hoy.json', JSON.stringify(finalData, null, 2));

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
