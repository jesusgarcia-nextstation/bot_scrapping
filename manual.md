# MANUAL DE OPERACIONES: ESTRATEGIA PRO "SHARP" NHL

## FASE 0: DATOS EXTRAS (NHL_games.csv)

1. **H2H (Head-to-Head):** Consultar historial de últimos 5 encuentros entre equipos.
2. **Forma Reciente:** Récord de últimos 10 partidos de cada equipo.
3. **Back-to-Back:** Si un equipo juega segundo día consecutivo, reducir confianza un 15%.
4. **Viajes (Travel):** Si el equipo visitante viaja más de 800 km desde el último partido, reducir su probabilidad de victoria un 15% Si jugo ayer, Si no bajar a 5%.

---

## PASO 1: ANÁLISIS DE MERCADO (FILTRO CONTRARIAN)

1. **Filtro Contrarian:** Si el `Bets %` en un equipo es > 75% Y la línea se mueve en SU CONTRA (cuota sube), el pick debe ser la **OPOSICIÓN** (valor sharp).
2. **Movimiento de Línea (Sharp Move):**
   - Si `Away Current` < `Away Open` = Dinero profesional en Away (favorito).
   - Si `Away Current` > `Away Open` = Dinero profesional en Home (underdog).
   - Usar como desempate cuando SV% y GAA sean similares.

---

## PASO 2: EL ALGORITMO DEL GANADOR

1. **Duelo de Porteros:**
   - Diferencia > .015 en SV% = Apuesta al mejor.
   - Si un portero es "Confirmed" y el otro no = Ventaja al confirmado.
2. **Lesiones PP1 (PESO CRÍTICO):**
   - Si el equipo favorito tiene OUT en PP1 (centro o defensa), reducir expectativa de goles en 0.75.
   - Si el underdog tiene bajas en PP1, mantener pick favorito.
3. **H2H:** Si el underdog domina H2H (3+ victorias en últimos 5), considerar +EV.
4. **Forma Reciente:** Si equipo con mejor forma (últimos 10) es underdog, aumentar confianza.

---

## PASO 3: EL ALGORITMO DE GOLES (OVER/UNDER)

1. **Suma de GAA:** (GAA Visitante + GAA Local).
2. **Ajuste por Public Betting:** Si el `Bets % Over` es > 80% y la línea ha subido (ej. de 6.0 a 6.5), busca el **UNDER** si los porteros tienen SV% combinado > 1.810.
3. **Back-to-Back:** Si ambos equipos vienen de jugar ayer, favor over (+0.5 línea), EXCEPTO si ambos porteros confirmados son los titulares

---

## PASO 4: FILTRO DE SPECIAL TEAMS

- Si el equipo favorito tiene bajas (OUT) en `POWER PLAY #1`, su probabilidad de cubrir el Spread (-1.5) cae un 40%. Prefiere el Moneyline (ML).

---

## ESCALA DE CONFIANZA ACTUALIZADA

| Condición                                                 | Estrellas  | Porcentaje |
| --------------------------------------------------------- | ---------- | ---------- |
| Todo coincide (porteros + SV% + H2H + forma + contrarian) | ⭐⭐⭐⭐⭐ | %          |
| Coinciden 3 de 4 factores                                 | ⭐⭐⭐⭐   |
| Coinciden 2 factores + injuries favorables                | ⭐⭐⭐     |
| Solo portero confirmado                                   | ⭐⭐       |
| Datos incompletos                                         | ⭐         |
