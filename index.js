import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import fs from 'fs/promises';
import ora from 'ora';
import https from 'https';
import http from 'http';

/**
 * Realiza una solicitud HTTP/HTTPS GET con manejo de redirecciones.
 * @param {string} url - La URL a solicitar.
 * @param {object} [options={}] - Opciones adicionales para la solicitud.
 * @param {number} [redirectCount=0] - Contador de redirecciones (interno).
 * @returns {Promise<string>} La respuesta como cadena de texto.
 * @throws {Error} Si hay demasiadas redirecciones o error en la solicitud.
 * @example
 * const data = await httpGet('https://api.example.com/data');
 */
export function httpGet(url, options = {}, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) {
      reject(new Error('Too many redirects'));
      return;
    }

    const client = url.startsWith('https') ? https : http;

    const requestOptions = {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/json, text/csv, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        ...options.headers,
      },
      timeout: 20000,
      ...options,
    };

    const req = client.request(url, requestOptions, (res) => {
      if (
        (res.statusCode === 301 ||
          res.statusCode === 302 ||
          res.statusCode === 307 ||
          res.statusCode === 308) &&
        res.headers.location
      ) {
        const newUrl = new URL(res.headers.location, url).href;
        console.log(`Redirect to: ${newUrl}`);
        httpGet(newUrl, options, redirectCount + 1)
          .then(resolve)
          .catch(reject);
        return;
      }

      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }

      let data = '';
      res.on('data', (chunk) => (data += chunk));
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
 * Parsea una cadena CSV en un array de objetos.
 * @param {string} csv - El contenido CSV como cadena de texto.
 * @returns {Array<Object>} Array de objetos, donde cada objeto representa una fila.
 * @example
 * const csv = 'name,age\nJohn,25\nJane,30';
 * const result = parseCSV(csv);
 * // [{ name: 'John', age: '25' }, { name: 'Jane', age: '30' }]
 */
export function parseCSV(csv) {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.replace(/"/g, '').trim());

  return lines
    .slice(1)
    .map((line) => {
      const values = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
      const obj = {};
      headers.forEach((header, i) => {
        let value = values[i]?.replace(/^"|"$/g, '').trim() || '';
        obj[header] = value;
      });
      return obj;
    })
    .filter((obj) => Object.values(obj).some((v) => v.trim().length > 0));
}

/**
 * Realiza scraping de una página web usando Playwright.
 * @param {object} context - El contexto del navegador.
 * @param {object} source - La configuración de la fuente a scrapear.
 * @param {string} source.url - La URL de la página.
 * @param {string} source.category - La categoría de la fuente.
 * @param {string} source.sport - El deporte asociado.
 * @param {string} [source.tableSelector] - Selector CSS para la tabla.
 * @returns {Promise<Array>} Los datos extraídos de la página.
 * @throws {Error} Si falla la navegación o extracción.
 */
async function scrapeWithPlaywright(context, source) {
  let page;
  try {
    page = await context.newPage();

    const response = await page.goto(source.url, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    if (response && !response.ok()) {
      throw new Error(`HTTP ${response.status()}`);
    }

    const waitTime =
      source.category === 'nhl-lineups'
        ? 12000
        : source.category === 'odds-las-vegas'
          ? 10000
          : source.category === 'public-betting'
            ? 8000
            : 5000;
    await new Promise((r) => setTimeout(r, waitTime));
    console.log(
      `[${source.sport}] ${source.category} - Espera completada (${waitTime}ms)`
    );

    const tableCount = await page.locator('table').count();
    console.log(
      `[${source.sport}] ${source.category} - Encontradas ${tableCount} tablas`
    );
    const results = await page.evaluate((src) => {
      if (src.category === 'nhl-lineups') {
        const lineupBoxes = document.querySelectorAll('.lineup__box');
        const data = [];

        for (const box of lineupBoxes) {
          const teamsText = box
            .querySelector('.lineup__teams')
            ?.textContent?.trim();
          const teamLines =
            teamsText
              ?.split('\n')
              .map((t) => t.trim())
              .filter((t) => t) || [];
          const homeTeam = teamLines[0] || '';
          const awayTeam = teamLines[teamLines.length - 1] || '';

          const goalies = Array.from(
            box.querySelectorAll('.lineup__player-highlight')
          ).map((p) => ({
            name: p.querySelector('a')?.textContent?.trim(),
            team: homeTeam,
            position: 'G',
          }));

          const players = Array.from(
            box.querySelectorAll('.lineup__player')
          ).map((p) => ({
            name: p.querySelector('a')?.textContent?.trim(),
            position: p.querySelector('.lineup__pos')?.textContent?.trim(),
            team: awayTeam,
          }));

          if (homeTeam && awayTeam) {
            data.push({
              homeTeam,
              awayTeam,
              goalies,
              players: players.slice(0, 20), // Limit for performance
            });
          }
        }

        return {
          headers: ['homeTeam', 'awayTeam', 'goalies', 'players'],
          data,
        };
      }

      if (src.category === 'public-betting') {
        const tables = document.querySelectorAll('table');
        console.log(`[public-betting] Found ${tables.length} tables`);
        for (let t = 0; t < tables.length; t++) {
          const rowCount = tables[t].querySelectorAll('tbody tr').length;
          console.log(`[public-betting] Table ${t}: ${rowCount} rows`);
        }

        if (tables.length === 0) {
          return {
            debug: 'No tables found for public-betting',
            error: 'No tables found',
            headers: [],
            data: [],
          };
        }

        const bettingTable = tables[0];
        const rows = Array.from(bettingTable.querySelectorAll('tbody tr'));
        console.log(`[public-betting] Using table 0 with ${rows.length} rows`);

        const data = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const cells = Array.from(row.querySelectorAll('td'));
          console.log(`[public-betting] Row ${i}: ${cells.length} cells`);

          if (cells.length >= 7) {
            const scheduled = cells[0]?.textContent?.trim() || '';
            console.log(`[public-betting] Row ${i} scheduled: "${scheduled}"`);
            const open = cells[1]?.textContent?.trim() || '';
            const bestOdds = cells[2]?.textContent?.trim() || '';
            const betsPercent = cells[3]?.textContent?.trim() || '';
            const moneyPercent = cells[4]?.textContent?.trim() || '';
            const diff = cells[5]?.textContent?.trim() || '';
            const totalBets = cells[6]?.textContent?.trim() || '';

            let homeTeam = '',
              awayTeam = '',
              gameTime = '';
            const timeMatch = scheduled.match(
              /^(\d{1,2}:\d{2} (?:AM|PM)|END \w+|Final(?: - \w+)?|(?:\w+ \d+:\d+\w+))/
            );
            if (timeMatch) {
              gameTime = timeMatch[1];
              const teamsPart = scheduled.replace(timeMatch[0], '').trim();
              console.log(
                `[public-betting] Row ${i} teamsPart: "${teamsPart}"`
              );

              const teamMatches = teamsPart.match(/([A-Z]{2,3})\d+/g);
              if (teamMatches && teamMatches.length >= 2) {
                awayTeam = teamMatches[0].replace(/\d+/, '');
                homeTeam = teamMatches[1].replace(/\d+/, '');
                console.log(
                  `[public-betting] Row ${i} parsed: away=${awayTeam}, home=${homeTeam}`
                );
              } else {
                console.log(
                  `[public-betting] Row ${i} no team matches: ${teamMatches}`
                );
              }
            } else {
              console.log(`[public-betting] Row ${i} no time match`);
            }

            const cleanBetsPercent = betsPercent
              .replace(/Right Arrow/g, '')
              .replace(/\.css-[a-z0-9]+\{[^}]*\}/g, '')
              .replace(/%/g, '')
              .trim();
            const cleanMoneyPercent = moneyPercent
              .replace(/Right Arrow/g, '')
              .replace(/\.css-[a-z0-9]+\{[^}]*\}/g, '')
              .replace(/%/g, '')
              .trim();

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
              Difference: diff,
              'Total Bets': totalBets.replace(/,/g, ''),
            };

            if (awayTeam && homeTeam) {
              data.push(dataEntry);
              console.log(
                `[public-betting] Added data for ${awayTeam} vs ${homeTeam}`
              );
            }
          }
        }

        return {
          headers: [
            'Game Time',
            'Away Team',
            'Home Team',
            'Open Line',
            'Best Odds',
            'Bets % Away',
            'Bets % Home',
            'Money % Away',
            'Money % Home',
            'Difference',
            'Total Bets',
          ],
          data: data.slice(0, 50), // Limit to reasonable number
        };
      }

      const selector = src.tableSelector || 'table';
      let table = document.querySelector(selector);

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

      const cleanText = (h) => h.replace(/\s+/g, ' ').trim();

      let headers = [];
      const thead = table.querySelector('thead');
      if (thead) {
        headers = Array.from(thead.querySelectorAll('th')).map((th) =>
          cleanText(th.innerText)
        );
      }
      if (headers.length === 0) {
        const firstRow = table.querySelector('tr');
        if (firstRow) {
          headers = Array.from(firstRow.querySelectorAll('th, td')).map((c) =>
            cleanText(c.innerText)
          );
        }
      }
      if (headers.length === 0) {
        const firstRowCells =
          table.querySelector('tr')?.querySelectorAll('td, th').length || 0;
        headers = Array.from(
          { length: firstRowCells },
          (_, i) => `Columna ${i + 1}`
        );
      }

      const allRows = Array.from(table.querySelectorAll('tr')).slice(
        headers.length > 0 ? 1 : 0
      );
      const data = [];
      for (const row of allRows) {
        const cells = Array.from(row.querySelectorAll('td, th'));
        if (cells.length === 0) continue;
        const entry = {};
        headers.forEach((header, i) => {
          entry[header] = cleanText(cells[i]?.innerText || '');
        });
        if (Object.values(entry).some((v) => v.length > 0)) {
          data.push(entry);
        }
      }

      return {
        headers,
        data: data.slice(0, 100), // Limitar
        debug: `Used general table scraper for ${src.category}`,
      };
    }, source);

    if (results.debug) {
      console.log(
        `[${source.sport}] ${source.category} DEBUG: ${results.debug}`
      );
    } else {
      console.log(
        `[${source.sport}] ${source.category} DEBUG: No debug info returned`
      );
    }

    console.log(
      `[${source.sport}] ${source.category}: ${results.data?.length || 0} filas extraídas`
    );

    await page.close();
    return results.data || [];
  } catch (error) {
    console.error(
      `[${source.sport}] ${source.category} - Error: ${error.message}`
    );
    if (page) {
      await page.close();
    }
    throw error;
  }
}

/**
 * Obtiene datos desde una API JSON.
 * @param {object} source - Configuración de la fuente API.
 * @param {string} source.url - URL de la API.
 * @param {object} [source.headers] - Headers para la solicitud.
 * @param {string} [source.dataPath] - Ruta para navegar en el JSON (ej. 'data.results').
 * @param {boolean} [source.extractGoalies] - Si extraer información de goalies para NHL.
 * @param {Array<string>} [source.datos] - Campos a extraer para NBA.
 * @param {object} [browser] - Instancia del navegador para fallback.
 * @returns {Promise<Array|object>} Los datos parseados de la API.
 * @throws {Error} Si falla la solicitud o parsing.
 */
async function fetchApi(source, browser = null) {
  try {
    const data = await httpGet(source.url, { headers: source.headers });
    const json = JSON.parse(data);

    let result = json;
    if (source.dataPath) {
      const paths = source.dataPath.split('.');
      for (const p of paths) {
        result = result?.[p];
      }
    }

    if (source.extractGoalies && Array.isArray(result)) {
      const goalies = [];
      for (const game of result) {
        if (game.homeTeam && game.awayTeam) {
          goalies.push({
            gameId: game.id,
            homeTeam: game.homeTeam?.abbrev,
            awayTeam: game.awayTeam?.abbrev,
            homeStarters: game.homeTeam?.starters || [],
            awayStarters: game.awayTeam?.starters || [],
          });
        }
      }
      return goalies;
    }

    if (
      Array.isArray(result) &&
      result.length > 0 &&
      Array.isArray(result[0])
    ) {
      const headers = result[0] || [];
      const dataRows = result.slice(1) || [];

      return dataRows
        .map((row) => {
          const entry = {};
          source.datos.forEach((dato) => {
            const headerIndex = headers.findIndex((h) =>
              h?.toLowerCase().includes(dato.toLowerCase().replace('_', ''))
            );
            if (headerIndex !== -1) {
              entry[dato] = row[headerIndex];
            }
          });
          return entry;
        })
        .filter((e) => Object.keys(e).length > 0);
    }

    return Array.isArray(result) ? result : [result];
  } catch (error) {
    console.error(
      `[${source.sport}] ${source.category} API error:`,
      error.message
    );

    if (browser) {
      console.log(
        `[${source.sport}] ${source.category} - Intentando con Playwright...`
      );
      return await fetchApiWithPlaywright(browser, source);
    }

    throw error;
  }
}

/**
 * Fallback para obtener datos de API usando Playwright cuando falla httpGet.
 * @param {object} browser - Instancia del navegador.
 * @param {object} source - Configuración de la fuente.
 * @returns {Promise<Array>} Los datos extraídos.
 * @throws {Error} Si falla el fallback.
 */
async function fetchApiWithPlaywright(browser, source) {
  const page = await browser.newPage();

  try {
    await page.setExtraHTTPHeaders(source.headers || {});
    await page.goto(source.url, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await page.waitForTimeout(2000);

    const result = await page.evaluate(() => {
      const pre = document.querySelector('pre');
      if (pre) {
        try {
          return JSON.parse(pre.textContent);
        } catch {
          return pre.textContent;
        }
      }

      for (const key of Object.keys(window)) {
        if (
          key.includes('INITIAL') ||
          key.includes('DATA') ||
          key.includes('STATE')
        ) {
          try {
            return window[key];
          } catch {
            // Ignore errors
          }
        }
      }

      return { error: 'No se pudo parsear respuesta' };
    });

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
 * Obtiene y parsea datos CSV desde una URL.
 * @param {object} source - Configuración de la fuente CSV.
 * @param {string} source.url - URL del archivo CSV.
 * @param {Array<string>} source.datos - Campos a mapear.
 * @returns {Promise<Array<Object>>} Los datos parseados y mapeados.
 * @throws {Error} Si falla la descarga o parsing.
 */
async function fetchCsv(source) {
  try {
    const data = await httpGet(source.url);
    const parsed = parseCSV(data);

    return parsed
      .map((row) => {
        const entry = {};
        source.datos.forEach((dato) => {
          const key = Object.keys(row).find(
            (k) =>
              k.toLowerCase() === dato.toLowerCase() ||
              k.toLowerCase().includes(dato.toLowerCase())
          );
          entry[dato] = key ? row[key] : '';
        });
        return entry;
      })
      .slice(0, 50);
  } catch (error) {
    console.error(
      `[${source.sport}] ${source.category} CSV error:`,
      error.message
    );
    throw error;
  }
}

/**
 * Ejecuta el scraping de una fuente específica con reintentos.
 * @param {object} browser - Instancia del navegador.
 * @param {object} source - Configuración de la fuente.
 * @param {string} source.type - Tipo de fuente ('api', 'csv_url', 'html').
 * @returns {Promise<Array|object>} Los datos extraídos o un objeto de error.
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

        case 'html': {
          context = await browser.newContext({
            userAgent:
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          });

          if (source.category === 'Lineups_Status') {
            source.waitTime = 15000;
          }

          const result = await scrapeWithPlaywright(context, source);
          await context.close();
          return result;
        }

        default:
          throw new Error(`Unknown type: ${source.type}`);
      }
    } catch (error) {
      lastError = error;
      console.log(
        `[${source.sport}] ${source.category} - Intento ${attempt} falló: ${error.message}`
      );

      if (context) {
        try {
          await context.close();
        } catch {
          // Ignore close errors
        }
      }

      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }

  return {
    error: `Failed after ${maxRetries} attempts: ${lastError?.message}`,
  };
}

/**
 * Función principal que ejecuta el proceso de scraping para todas las fuentes.
 */
async function main() {
  const spinner = ora('🛠️ Cargando fuentes desde sources.json...').start();

  try {
    const sourcesRaw = await fs.readFile('./sources.json', 'utf-8');
    const sportsSources = JSON.parse(sourcesRaw);

    chromium.use(StealthPlugin());

    const finalData = {
      timestamp: new Date().toISOString(),
      sports: {},
      errors: [],
      summary: {
        total: sportsSources.length,
        success: 0,
        failed: 0,
      },
    };

    for (const source of sportsSources) {
      spinner.start(`📡 ${source.sport} - ${source.category}...`);

      let browser = null;
      try {
        browser = await chromium.launch({
          headless: false,
          executablePath: '/usr/bin/brave',
          slowMo: 500,
          args: ['--disable-dev-shm-usage', '--no-sandbox'],
        });

        const result = await scrapeSource(browser, source);

        if (result && result.error) {
          finalData.errors.push({
            source: `${source.sport}_${source.category}`,
            error: result.error,
          });
          finalData.summary.failed++;
        } else if (Array.isArray(result) && result.length > 0) {
          finalData.sports[`${source.sport}_${source.category}`] = result;
          finalData.summary.success++;
          spinner.succeed(
            `✅ ${source.sport} - ${source.category}: ${result.length} datos`
          );
        } else {
          finalData.errors.push({
            source: `${source.sport}_${source.category}`,
            error: 'No data extracted',
          });
          finalData.summary.failed++;
          spinner.warn(`⚠️ ${source.sport} - ${source.category}: Sin datos`);
        }

        if (browser) {
          try {
            await browser.close();
          } catch {
            // Ignore close errors
          }
        }
      } catch (error) {
        finalData.errors.push({
          source: `${source.sport}_${source.category}`,
          error: error.message,
        });
        finalData.summary.failed++;
        spinner.fail(
          `❌ ${source.sport} - ${source.category}: ${error.message}`
        );

        if (browser) {
          try {
            await browser.close();
          } catch {
            // Ignore close errors
          }
        }
      }

      await new Promise((r) => setTimeout(r, 3000));
    }

    const filename = `stats_${finalData.timestamp
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .replace(/[-]\d{2}:\d{2}$/, '')}.json`;
    await fs.writeFile(filename, JSON.stringify(finalData, null, 2));

    spinner.succeed(`
🎉 Extracción completada
    ✅ Exitosos: ${finalData.summary.success}
    ❌ Fallidos: ${finalData.summary.failed}
    📁 Guardado en: ${filename}
        `);
  } catch (err) {
    spinner.fail(`❌ Error crítico: ${err.message}`);
    console.error(err);
  }
}

// Ejecutar
main();
