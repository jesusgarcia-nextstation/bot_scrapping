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
        'Accept-Encoding': 'gzip, deflate, br',
        Connection: 'keep-alive',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-origin',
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
 * Realiza scraping de una página web usando Playwright con página existente.
 */
async function scrapeWithPlaywrightWithPage(page, source) {
  try {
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
        : source.category === 'Lineups_Status'
          ? 20000
          : source.category === 'odds-las-vegas'
            ? 10000
            : source.category === 'public-betting'
              ? 15000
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
          // Extraer equipos
          const awayAbbr =
            box
              .querySelector('.lineup__team.is-visit .lineup__abbr')
              ?.textContent?.trim() || '';
          const homeAbbr =
            box
              .querySelector('.lineup__team.is-home .lineup__abbr')
              ?.textContent?.trim() || '';
          const awayName =
            box
              .querySelector('.lineup__mteam.is-visit')
              ?.textContent?.replace(/\(.*\)/, '')
              .trim() || awayAbbr;
          const homeName =
            box
              .querySelector('.lineup__mteam.is-home')
              ?.textContent?.replace(/\(.*\)/, '')
              .trim() || homeAbbr;

          // Extraer record
          const awayWL =
            box
              .querySelector('.lineup__mteam.is-visit .lineup__wl')
              ?.textContent?.trim() || '';
          const homeWL =
            box
              .querySelector('.lineup__mteam.is-home .lineup__wl')
              ?.textContent?.trim() || '';

          // Extraer linea y total
          const lineOdds =
            box.querySelector('.lineup__odds-item')?.textContent?.trim() || '';
          const overUnder =
            box
              .querySelector('.lineup__odds-item:nth-child(2)')
              ?.textContent?.trim() || '';

          // Extraer goalies de cada equipo
          const extractGoalie = (listClass) => {
            const list = box.querySelector(`.lineup__list.${listClass}`);
            const highlight = list?.querySelector('.lineup__player-highlight');
            const name =
              highlight
                ?.querySelector('.lineup__player-highlight-name a')
                ?.textContent?.trim() || '';
            const status = highlight?.textContent?.includes('Confirmed')
              ? 'Confirmed'
              : '';
            return { name, status };
          };

          const awayGoalie = extractGoalie('is-visit');
          const homeGoalie = extractGoalie('is-home');

          // Extraer jugadores por posicion
          const extractPlayers = (listClass) => {
            const list = box.querySelector(`.lineup__list.${listClass}`);
            const players = [];
            let currentSection = ' starters';

            list
              ?.querySelectorAll('.lineup__player, .lineup__title')
              .forEach((el) => {
                if (el.classList.contains('lineup__title')) {
                  currentSection = el.textContent?.trim() || '';
                } else if (el.classList.contains('lineup__player')) {
                  const name = el.querySelector('a')?.textContent?.trim() || '';
                  const position =
                    el.querySelector('.lineup__pos')?.textContent?.trim() || '';
                  const injury =
                    el.querySelector('.lineup__inj')?.textContent?.trim() || '';
                  if (name) {
                    if (currentSection === 'INJURIES') {
                      players.push({ name, position, status: injury });
                    } else {
                      players.push({ name, position, section: currentSection });
                    }
                  }
                }
              });
            return players;
          };

          const awayPlayers = extractPlayers('is-visit');
          const homePlayers = extractPlayers('is-home');

          if (awayAbbr || homeAbbr) {
            data.push({
              matchTitle: `${awayName} at ${homeName}`,
              awayTeam: awayAbbr,
              homeTeam: homeAbbr,
              awayRecord: awayWL,
              homeRecord: homeWL,
              lineOdds,
              overUnder,
              awayGoalie,
              homeGoalie,
              awayPlayers,
              homePlayers,
            });
          }
        }

        return {
          headers: [
            'matchTitle',
            'awayTeam',
            'homeTeam',
            'awayGoalie',
            'homeGoalie',
            'awayPlayers',
            'homePlayers',
          ],
          data,
        };
      }

      // NHL Lineups Status - nueva estructura dailyfaceoff.com
      if (src.category === 'Lineups_Status') {
        // Buscar todos los articles que contengan un titulo con clase bg-primary
        const allArticles = document.querySelectorAll('article');
        console.log(`[Lineups_Status] Total articles: ${allArticles.length}`);

        // Filtrar articles que tienen titulo de partido
        const articles = [];
        for (const article of allArticles) {
          const titleSpan = article.querySelector('.bg-primary span.text-3xl');
          if (titleSpan && titleSpan.textContent?.trim()) {
            articles.push(article);
          }
        }

        console.log(
          `[Lineups_Status] Articles con partido: ${articles.length}`
        );

        const data = [];
        const seenMatches = new Set();

        for (const article of articles) {
          // Extraer titulo del partido (ej: "Winnipeg Jets at New York Rangers")
          const titleSpan = article.querySelector('.bg-primary span.text-3xl');
          const matchTitle = titleSpan?.textContent?.trim() || '';

          // Deduplicar por matchTitle
          if (seenMatches.has(matchTitle)) {
            continue;
          }
          if (matchTitle) {
            seenMatches.add(matchTitle);
          }

          // Separar equipos (formato: "Equipo Visitante at Equipo Local")
          const atIndex = matchTitle.indexOf(' at ');
          let awayTeam = '',
            homeTeam = '';
          if (atIndex !== -1) {
            awayTeam = matchTitle.substring(0, atIndex).trim();
            homeTeam = matchTitle.substring(atIndex + 4).trim();
          }

          // Extraer fecha del partido
          const dateSpan = article.querySelector('.bg-primary span.text-base');
          const gameDate = dateSpan?.textContent?.trim() || '';

          // Encontrar los dos equipos en el partido
          // Usamos querySelectorAll con funcion para evitar problema con w-1/2
          const allDivs = article.querySelectorAll('[class*="w-1/2"]');
          const teamStats = [];

          for (const teamDiv of allDivs) {
            // Nombre del goalie - buscar por clase que contenga text-lg o text-2xl
            const nameSpans = teamDiv.querySelectorAll('[class*="text-lg"]');
            let goalieName = '';
            for (const span of nameSpans) {
              const text = span.textContent?.trim() || '';
              // El nombre tiene letras y espacios, no es estado ni fecha
              if (
                text &&
                !text.includes('Confirmed') &&
                !text.includes('@') &&
                text.length > 2
              ) {
                goalieName = text;
                break;
              }
            }

            // Estado (Confirmed, etc) - buscar en clase text-green-700
            const statusDiv = teamDiv.querySelector('.text-green-700');
            const confirmedSpan = statusDiv?.querySelector(
              'span.text-center:not(.text-sm)'
            );
            const status = confirmedSpan?.textContent?.trim() || '';

            // Fecha de confirmacion
            const confirmDateSpan = statusDiv?.querySelector('.text-sm');
            const confirmDate = confirmDateSpan?.textContent?.trim() || '';

            // Ranking (numero en el circulo)
            const rankingSpan = teamDiv.querySelector('.size-10 span.text-lg');
            const ranking = rankingSpan?.textContent?.trim() || '';

            // Estadisticas del goleador (estan en tabla dentro de div hidden)
            const statsTable = teamDiv.querySelector('table');
            let stats = {};
            if (statsTable) {
              const rows = statsTable.querySelectorAll('tr');
              for (const row of rows) {
                const cells = row.querySelectorAll('td');
                if (cells.length >= 2) {
                  const key =
                    cells[0].textContent?.trim()?.replace(':', '') || '';
                  const value = cells[1].textContent?.trim() || '';
                  if (key && value) {
                    stats[key] = value;
                  }
                }
              }
            }

            // Mensaje de confirmacion (ej: "Comrie will start vs. NYR on Sunday.")
            const msgDiv = teamDiv.querySelector('.mt-4 .font-bold');
            const confirmMessage = msgDiv?.textContent?.trim() || '';

            // Fuente de la informacion
            const sourceLink = teamDiv.querySelector('.mt-4 a');
            const sourceText = sourceLink?.textContent?.trim() || '';
            const sourceUrl = sourceLink?.href || '';

            if (goalieName) {
              teamStats.push({
                goalieName,
                status,
                confirmDate,
                ranking,
                ...stats,
                confirmMessage,
                source: sourceText,
                sourceUrl,
              });
            }
          }

          if (awayTeam || homeTeam) {
            console.log(
              `[Lineups_Status] Partido encontrado: ${awayTeam} at ${homeTeam}, goalies encontrados: ${teamStats.length}`
            );
            data.push({
              matchTitle,
              gameDate,
              awayTeam,
              homeTeam,
              awayGoalie: teamStats[0] || null,
              homeGoalie: teamStats[1] || null,
            });
          }
        }

        return {
          headers: [
            'matchTitle',
            'gameDate',
            'awayTeam',
            'homeTeam',
            'awayGoalie',
            'homeGoalie',
          ],
          data,
          debug: `Articulos: ${articles.length}, Partidos encontrados: ${data.length}`,
        };
      }

      if (src.category === 'public-betting') {
        console.log('[public-betting] Iniciando extraccion...');
        const tables = document.querySelectorAll('table');
        console.log(`[public-betting] Found ${tables.length} tables`);

        if (tables.length === 0) {
          return {
            debug: 'No tables found for public-betting',
            error: 'No tables found',
            headers: [],
            data: [],
          };
        }

        const bettingTable = tables[0];
        const rows = Array.from(bettingTable.querySelectorAll('tbody tr, tr'));
        console.log(`[public-betting] Processing ${rows.length} rows`);

        const data = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const cells = Array.from(row.querySelectorAll('td, th'));

          if (cells.length < 2) continue;

          const scheduled = cells[0]?.textContent?.trim() || '';
          const open = cells[1]?.textContent?.trim() || '';
          const bestOdds = cells[2]?.textContent?.trim() || '';
          const betsPercent = cells[3]?.textContent?.trim() || '';
          const moneyPercent = cells[4]?.textContent?.trim() || '';
          const diff = cells[5]?.textContent?.trim() || '';
          const totalBets = cells[6]?.textContent?.trim() || '';

          // La primera celda contiene: "7:30 PM SenatorsOTT41RangersNYR42"
          // Extraer tiempo, equipos y scores
          const timeMatch = scheduled.match(/^(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
          const gameTime = timeMatch ? timeMatch[1].trim() : '';

          // Buscar equipos (formato: "SenatorsOTT" y "RangersNYR")
          const teamMatches = scheduled.match(/([A-Z][a-z]+)([A-Z]{2,3})/g);
          let awayTeam = '',
            homeTeam = '',
            awayScore = '',
            homeScore = '';

          if (teamMatches && teamMatches.length >= 2) {
            const awayMatch = teamMatches[0].match(
              /([A-Z][a-z]+)([A-Z]{2,3})(\d+)?/
            );
            if (awayMatch) {
              awayTeam = awayMatch[2] || '';
              awayScore = awayMatch[3] || '';
            }
            const homeMatch = teamMatches[1].match(
              /([A-Z][a-z]+)([A-Z]{2,3})(\d+)?/
            );
            if (homeMatch) {
              homeTeam = homeMatch[2] || '';
              homeScore = homeMatch[3] || '';
            }
          }

          console.log(
            `[public-betting] Row ${i}: time="${gameTime}" away=${awayTeam} home=${homeTeam}`
          );

          // Limpiar porcentajes
          const cleanBets = betsPercent
            .replace(/Right Arrow/gi, '')
            .replace(/css-.*?\{[^}]*\}/g, '')
            .replace(/<[^>]*>/g, '')
            .trim();
          const betsPercents = cleanBets.match(/(\d+)%/g);
          const betsAway = betsPercents?.[0]?.replace('%', '') || '';
          const betsHome = betsPercents?.[1]?.replace('%', '') || '';

          const cleanMoney = moneyPercent
            .replace(/Right Arrow/gi, '')
            .replace(/css-.*?\{[^}]*\}/g, '')
            .replace(/<[^>]*>/g, '')
            .trim();
          const moneyPercents = cleanMoney.match(/(\d+)%/g);
          const moneyAway = moneyPercents?.[0]?.replace('%', '') || '';
          const moneyHome = moneyPercents?.[1]?.replace('%', '') || '';

          const dataEntry = {
            'Game Time': gameTime,
            'Away Team': awayTeam,
            'Home Team': homeTeam,
            'Away Score': awayScore,
            'Home Score': homeScore,
            'Open Line': open,
            'Best Odds': bestOdds,
            'Bets % Away': betsAway,
            'Bets % Home': betsHome,
            'Money % Away': moneyAway,
            'Money % Home': moneyHome,
            Difference: diff,
            'Total Bets': totalBets.replace(/,/g, ''),
          };

          if (awayTeam && homeTeam) {
            data.push(dataEntry);
            console.log(`[public-betting] Added: ${awayTeam} vs ${homeTeam}`);
          }
        }

        return {
          headers: [
            'Game Time',
            'Away Team',
            'Home Team',
            'Away Score',
            'Home Score',
            'Open Line',
            'Best Odds',
            'Bets % Away',
            'Bets % Home',
            'Money % Away',
            'Money % Home',
            'Difference',
            'Total Bets',
          ],
          data: data.slice(0, 50),
          debug: `Extraccion completada: ${data.length} partidos`,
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
        let hasData = false;
        let nameValue = '';
        headers.forEach((header, i) => {
          const cellValue = cleanText(cells[i]?.innerText || '');
          entry[header] = cellValue;
          // Guardar el valor del nombre para validar
          if (header.toLowerCase() === 'name') {
            nameValue = cellValue;
          }
          // Verificar si hay datos útiles
          if (cellValue && cellValue.length > 0) {
            hasData = true;
          }
        });

        // Filtrar filas vacías o sin nombre válido
        // 1. Verificar que tenga algún dato
        // 2. Verificar que el nombre no sea vacío ni solo un número
        // 3. Verificar que no sea fila de encabezado
        const isOnlyNumber = /^\d+$/.test(nameValue);
        const isHeaderRow =
          nameValue.toLowerCase().includes('player') ||
          nameValue.toLowerCase().includes('name') ||
          nameValue.toLowerCase().includes('goalie');

        if (hasData && !isOnlyNumber && !isHeaderRow) {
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

    // NO cerramos la página - se devuelve al pool
    return results.data || [];
  } catch (error) {
    console.error(
      `[${source.sport}] ${source.category} - Error: ${error.message}`
    );
    // La página se cierra en caso de error para no dejar páginas en estado inconsistente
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

    // Transformar datos de dailyfaceoff starting-goalies
    if (source.category === 'Lineups_Status' && Array.isArray(result)) {
      const transformed = result.map((game) => ({
        matchTitle: `${game.awayTeamName} at ${game.homeTeamName}`,
        gameDate: `${game.date} | ${game.time} GMT-4`,
        awayTeam: game.awayTeamName,
        homeTeam: game.homeTeamName,
        awayGoalie: {
          goalieName: game.awayGoalieName,
          status: game.awayNewsStrengthName || '',
          confirmDate: game.awayNewsCreatedAt || '',
          ranking: game.awayGoalieRating || game.awayGoaliePositionRank || '',
          'W-L-OTL': `${game.awayGoalieWins}-${game.awayGoalieLosses}-${game.awayGoalieOvertimeLosses}`,
          GAA: game.awayGoalieGoalsAgainstAvg,
          'SV%': game.awayGoalieSavePercentage,
          SO: game.awayGoalieShutouts,
          confirmMessage: game.awayNewsDetails || '',
          source: game.awayNewsSourceName || '',
          sourceUrl: game.awayNewsSourceUrl || '',
        },
        homeGoalie: {
          goalieName: game.homeGoalieName,
          status: game.homeNewsStrengthName || '',
          confirmDate: game.homeNewsCreatedAt || '',
          ranking: game.homeGoalieRating || game.homeGoaliePositionRank || '',
          'W-L-OTL': `${game.homeGoalieWins}-${game.homeGoalieLosses}-${game.homeGoalieOvertimeLosses}`,
          GAA: game.homeGoalieGoalsAgainstAvg,
          'SV%': game.homeGoalieSavePercentage,
          SO: game.homeGoalieShutouts,
          confirmMessage: game.homeNewsDetails || '',
          source: game.homeNewsSourceName || '',
          sourceUrl: game.homeNewsSourceUrl || '',
        },
      }));
      return transformed;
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

      // Transformar datos de dailyfaceoff starting-goalies
      if (source.category === 'Lineups_Status' && Array.isArray(data)) {
        const transformed = data.map((game) => ({
          matchTitle: `${game.awayTeamName} at ${game.homeTeamName}`,
          gameDate: `${game.date} | ${game.time} GMT-4`,
          awayTeam: game.awayTeamName,
          homeTeam: game.homeTeamName,
          awayGoalie: {
            goalieName: game.awayGoalieName,
            status: game.awayNewsStrengthName || '',
            confirmDate: game.awayNewsCreatedAt || '',
            ranking: game.awayGoalieRating || game.awayGoaliePositionRank || '',
            'W-L-OTL': `${game.awayGoalieWins}-${game.awayGoalieLosses}-${game.awayGoalieOvertimeLosses}`,
            GAA: game.awayGoalieGoalsAgainstAvg,
            'SV%': game.awayGoalieSavePercentage,
            SO: game.awayGoalieShutouts,
            confirmMessage: game.awayNewsDetails || '',
            source: game.awayNewsSourceName || '',
            sourceUrl: game.awayNewsSourceUrl || '',
          },
          homeGoalie: {
            goalieName: game.homeGoalieName,
            status: game.homeNewsStrengthName || '',
            confirmDate: game.homeNewsCreatedAt || '',
            ranking: game.homeGoalieRating || game.homeGoaliePositionRank || '',
            'W-L-OTL': `${game.homeGoalieWins}-${game.homeGoalieLosses}-${game.homeGoalieOvertimeLosses}`,
            GAA: game.homeGoalieGoalsAgainstAvg,
            'SV%': game.homeGoalieSavePercentage,
            SO: game.homeGoalieShutouts,
            confirmMessage: game.homeNewsDetails || '',
            source: game.homeNewsSourceName || '',
            sourceUrl: game.homeNewsSourceUrl || '',
          },
        }));
        return transformed;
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
 * Ejecuta el scraping de una fuente específica con página pre-asignada.
 */
async function scrapeSourceWithPage(browser, page, source) {
  const maxRetries = 2;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      switch (source.type) {
        case 'api':
          return await fetchApi(source, browser);

        case 'csv_url':
          return await fetchCsv(source);

        case 'html': {
          if (source.category === 'Lineups_Status') {
            source.waitTime = 15000;
          }

          // Usar página directamente sin crear nuevo contexto
          const result = await scrapeWithPlaywrightWithPage(page, source);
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

    // Filtrar solo fuentes activas
    const activeSources = sportsSources.filter((s) => s.active !== false);
    console.log(
      `\n📋 Fuentes activas: ${activeSources.length} de ${sportsSources.length}`
    );

    // Configuración de paralelismo
    const CONCURRENCY = 3;

    // Crear navegador una sola vez
    console.log('🚀 Iniciando navegador...');
    const browser = await chromium.launch({
      headless: false,
      executablePath: '/usr/bin/brave',
      slowMo: 500,
      args: [
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-popup-blocking',
        '--disable-infobars',
        '--no-default-browser-check',
        '--no-first-run',
      ],
    });

    // Crear UN SOLO contexto - todas las páginas serán pestañas dentro de este contexto
    const context = await browser.newContext();

    // Pool de páginas (máx 3 paralelas)
    const pagePool = {
      pages: [],
      max: 3,
      inUse: new Set(),
      context: context, // Guardamos el contexto para crear páginas
    };

    // Función para obtener página del pool - todas las páginas son pestañas del mismo contexto
    async function getPageFromPool() {
      // Reutilizar página si hay disponible
      if (pagePool.pages.length > 0) {
        const page = pagePool.pages.pop();
        pagePool.inUse.add(page);
        console.log(
          `🔄 Reutilizando página. Páginas en uso: ${pagePool.inUse.size}`
        );
        return page;
      }
      // Crear nueva página (pestaña) dentro del mismo contexto si no llegamos al límite
      if (pagePool.inUse.size < pagePool.max) {
        const page = await pagePool.context.newPage();
        pagePool.inUse.add(page);
        console.log(
          `🆕 Creando nueva pestaña. Total pestañas en uso: ${pagePool.inUse.size}`
        );
        return page;
      }
      // Esperar hasta que haya página disponible
      console.log(
        `⏳ Esperando página disponible. En uso: ${pagePool.inUse.size}, Máx: ${pagePool.max}`
      );
      await new Promise((r) => setTimeout(r, 1000));
      return getPageFromPool();
    }

    // Función para devolver página al pool
    function releasePageToPool(page) {
      pagePool.inUse.delete(page);
      pagePool.pages.push(page);
      console.log(
        `♻️ Página devuelta al pool. Páginas disponibles: ${pagePool.pages.length}, En uso: ${pagePool.inUse.size}`
      );
    }

    // Función para procesar una fuente
    async function processSource(source) {
      const sourceSpinner = ora(
        `📡 ${source.sport} - ${source.category}...`
      ).start();

      let page = null;
      try {
        page = await getPageFromPool();

        const result = await scrapeSourceWithPage(browser, page, source);

        if (result && result.error) {
          finalData.errors.push({
            source: `${source.sport}_${source.category}`,
            error: result.error,
          });
          finalData.summary.failed++;
          sourceSpinner.fail(
            `❌ ${source.sport} - ${source.category}: ${result.error}`
          );
        } else if (Array.isArray(result) && result.length > 0) {
          finalData.sports[`${source.sport}_${source.category}`] = result;
          finalData.summary.success++;
          sourceSpinner.succeed(
            `✅ ${source.sport} - ${source.category}: ${result.length} datos`
          );
        } else {
          finalData.errors.push({
            source: `${source.sport}_${source.category}`,
            error: 'No data extracted',
          });
          finalData.summary.failed++;
          sourceSpinner.warn(
            `⚠️ ${source.sport} - ${source.category}: Sin datos`
          );
        }
      } catch (error) {
        finalData.errors.push({
          source: `${source.sport}_${source.category}`,
          error: error.message,
        });
        finalData.summary.failed++;
        sourceSpinner.fail(
          `❌ ${source.sport} - ${source.category}: ${error.message}`
        );
      } finally {
        if (page) {
          // Limpiar página para reuse
          try {
            await page.evaluate(() => {
              document.body.innerHTML = '';
            });
          } catch {
            // Ignorar errores al limpiar página
          }
          releasePageToPool(page);
        }
      }
    }

    // Procesar fuentes en paralelo (máx 3 a la vez)
    for (let i = 0; i < activeSources.length; i += CONCURRENCY) {
      const batch = activeSources.slice(i, i + CONCURRENCY);
      console.log(
        `\n🔄 Procesando batch ${Math.floor(i / CONCURRENCY) + 1}: ${batch.map((s) => s.category).join(', ')}`
      );
      console.log(
        `📊 Estado del navegador: Páginas disponibles: ${pagePool.pages.length}, En uso: ${pagePool.inUse.size}`
      );

      // Mostrar páginas activas del contexto
      const contextPages = context.pages();
      console.log(
        `🖥️ Pestañas activas en el navegador: ${contextPages.length}`
      );

      await Promise.all(
        batch.map((source, idx) => processSource(source, i + idx))
      );
    }

    // Cerrar contexto y navegador al final
    console.log('🔚 Cerrando navegador...');
    try {
      await context.close();
      await browser.close();
    } catch {
      // Ignorar errores al cerrar
    }

    // Formato legible: stats_2026-03-23_16-25 (fecha_hora)
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const filename = `stats_${year}-${month}-${day}_${hours}-${minutes}.json`;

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
