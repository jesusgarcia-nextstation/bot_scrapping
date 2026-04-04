# Bot de Scraping de Datos Deportivos

Este proyecto es un bot automatizado para extraer datos estadísticos de la NHL (National Hockey League) y otras ligas deportivas desde múltiples fuentes web..

## Características

- **Scraping múltiple**: Extrae datos de estadísticas de equipos, porteros, alineaciones, probabilidades y más
- **Fuentes variadas**: Soporta diferentes tipos de fuentes (HTML, API JSON, CSV)
- **Sigilo integrado**: Usa plugins de stealth para evitar detección
- **Manejo de errores**: Reintentos automáticos y manejo de fallos
- **Salida estructurada**: Guarda los datos en formato JSON organizado

## Tecnologías utilizadas

- **Node.js** con módulos ES6
- **Playwright** para automatización web
- **Stealth Plugin** para evasión de detección
- **Ora** para indicadores de progreso

## Instalación

```bash
pnpm install
```

## Uso

Ejecuta el bot con:

```bash
node index.js
```

El bot procesará todas las fuentes configuradas en `sources.json` y guardará los resultados en `stats_hoy.json`.

## Configuración

### Fuentes de datos

Las fuentes de scraping se configuran en el archivo `sources.json`. Cada fuente incluye:

- `sport`: Deporte (ej: "NHL")
- `category`: Categoría de datos
- `url`: URL a scrapear
- `type`: Tipo de fuente ("html", "api", "csv_url")
- `tableSelector`: Selector CSS para tablas (opcional)

### Ejemplo de fuente

```json
{
  "sport": "NHL",
  "category": "Team_Stats_5v5",
  "url": "https://www.naturalstattrick.com/teamtable.php",
  "tableSelector": "#teams",
  "type": "html"
}
```

## Salida

Los datos extraídos se guardan en `stats_hoy.json` con la siguiente estructura:

```json
{
  "timestamp": "2026-03-23T12:03:15.457Z",
  "sports": {
    "NHL_Team_Stats_5v5": [...],
    "NHL_Goalie_Analytics": [...]
  },
  "errors": [],
  "summary": {
    "total": 7,
    "success": 5,
    "failed": 2
  }
}
```

## Manejo de errores

El bot incluye manejo robusto de errores:

- Reintentos automáticos (hasta 2 intentos por fuente)
- Fallback a Playwright para APIs que fallan
- Logging detallado de errores
- Resumen final de éxitos/fallos

## Limitaciones

- Requiere navegador Brave instalado (`/usr/bin/brave`)
- Algunos sitios pueden bloquear el scraping
- Dependiente de la estructura HTML de las fuentes

## Desarrollo

### Agregar nueva fuente

1. Agregar entrada en `sources.json`
2. Implementar lógica específica si es necesario en `index.js`
3. Probar con `node index.js`

### Tipos de scraping soportados

- **HTML**: Scraping de tablas con selectores CSS
- **API**: Llamadas directas a endpoints JSON
- **CSV**: Descarga y parsing de archivos CSV

## Licencia

ISC
