# 📊 Glosario Profesional NHL (Basado en el primer objeto de cada array)

---

# 🧩 NHL_Lineups_Status

## 📌 Partido

- `matchTitle`: Nombre del enfrentamiento.
- `gameDate`: Fecha y hora del partido.
- `awayTeam`: Equipo visitante.
- `homeTeam`: Equipo local.

## 🧤 Porteros (`awayGoalie` / `homeGoalie`)

- `goalieName`: Nombre del portero.
- `status`: Estado (Confirmed, Likely, etc.).
- `confirmDate`: Fecha de confirmación.
- `ranking`: Rating analítico del portero.
- `W-L-OTL`: Récord.
- `GAA`: Promedio de goles permitidos.
- `SV%`: Porcentaje de atajadas.
- `SO`: Shutouts.
- `confirmMessage`: Contexto de confirmación.
- `source`: Fuente de información.
- `sourceUrl`: URL de la fuente.

---

# 📈 NHL_Team_Stats_5v5

## 🧾 Generales

- ``: Ranking del equipo.
- `Team`: Nombre del equipo.
- `GP`: Juegos jugados.
- `TOI`: Tiempo total en hielo.
- `W`: Victorias.
- `L`: Derrotas.
- `OTL`: Derrotas en overtime.
- `ROW`: Victorias sin shootout.
- `Points`: Puntos.
- `Point %`: Eficiencia de puntos.

## 🔥 Posesión

- `CF`: Intentos de tiro a favor.
- `CA`: Intentos en contra.
- `CF%`: Dominio de posesión.

## 📊 Fenwick

- `FF`: Intentos sin bloqueos a favor.
- `FA`: En contra.
- `FF%`: Dominio Fenwick.

## 🎯 Tiros

- `SF`: Tiros a puerta.
- `SA`: En contra.
- `SF%`: Porcentaje.

## 🥅 Goles

- `GF`: Goles a favor.
- `GA`: Goles en contra.
- `GF%`: Dominio real.

## 📈 Expected Goals

- `xGF`: Goles esperados a favor.
- `xGA`: En contra.
- `xGF%`: Dominio esperado.

## ⚠️ Scoring Chances

- `SCF`: Oportunidades a favor.
- `SCA`: En contra.
- `SCF%`: Dominio.

- `SCSF`: Tiros en chances.
- `SCSA`: En contra.
- `SCSF%`: Porcentaje.

- `SCGF`: Goles en chances.
- `SCGA`: En contra.
- `SCGF%`: Eficiencia.

- `SCSH%`: Conversión.
- `SCSV%`: Salvadas.

## 🔴 High Danger

- `HDCF`: Chances de alto peligro.
- `HDCA`: En contra.
- `HDCF%`: Dominio.

- `HDSF`: Tiros.
- `HDSA`: En contra.
- `HDSF%`: Porcentaje.

- `HDGF`: Goles.
- `HDGA`: En contra.
- `HDGF%`: Eficiencia.

- `HDSH%`: Conversión.
- `HDSV%`: Salvadas.

## 🟡 Medium Danger

- `MDCF`, `MDCA`, `MDCF%`
- `MDSF`, `MDSA`, `MDSF%`
- `MDGF`, `MDGA`, `MDGF%`
- `MDSH%`, `MDSV%`

## 🟢 Low Danger

- `LDCF`, `LDCA`, `LDCF%`
- `LDSF`, `LDSA`, `LDSF%`
- `LDGF`, `LDGA`, `LDGF%`
- `LDSH%`, `LDSV%`

## 🎯 Finales

- `SH%`: Eficiencia ofensiva.
- `SV%`: Eficiencia defensiva.
- `PDO`: Indicador de varianza/suerte.

---

# 🧤 NHL_Goalie_Analytics

- `Name`: Nombre + ranking del portero. :contentReference[oaicite:0]{index=0}
- `Games Played`: Partidos jugados.
- `Goals Against`: Goles permitidos.
- `Expected Goals Against`: Goles esperados en contra.
- `Goals Saved Above Expected`: Goles evitados vs expectativa (GSAA).
- `Goals Saved Above Expected Per 60`: GSAA por 60 min.
- `% of Expected Goals Saved Above Average`: % sobre promedio.

## 📊 Rendimiento de tiro

- `Save % on Unblocked Shots`: % en tiros sin bloquear.
- `xSave % on Unblocked Shots`: % esperado.
- `Save % Above Expected`: Diferencia vs esperado.
- `Save % on Shots On Goal`: % en tiros a puerta.

## 📉 GAA avanzado

- `GAA`: Promedio de goles.
- `xGAA`: Goles esperados.
- `GAA Better Than Expected`: Diferencia positiva/negativa.

## 🧠 Impacto

- `Wins Above Replacement`: Victorias sobre reemplazo.
- `Icetime (Minutes)`: Tiempo jugado.

## 🔁 Control de rebotes

- `Rebounds Per Save`: Rebotes por atajada.
- `Puck Freezes Per Save`: Congela puck por atajada.

## 🛡️ Volumen de juego

- `Saves on Shots On Goal`: Saves en tiros a puerta.
- `Saves on Unblocked Shot Attempts`: Saves en intentos sin bloqueo.

## 📊 Contexto defensivo

- `% of Shot Attempts Blocked By Teammates`: Bloqueos del equipo.
- `% of Unblocked Shot Attempts Against On Goal`: % que llegan a portería.
- `Expected % of Unblocked Shot Attempts Against On Goal`: Esperado.
- `On Goal % Above Expected`: Diferencia.

## 🎯 Por nivel de peligro

- `Low Danger Unblocked Shot Attempt Save %`
- `xLow Danger Unblocked Shot Attempt Save %`
- `Low Danger Unblocked Shot Attempt Save% Above Expected`

- `Medium Danger Unblocked Shot Attempt Save %`
- `xMedium Danger Unblocked Shot Attempt Save %`
- `Medium Danger Unblocked Shot AttemptSave % Above Expected`

- `High Danger Unblocked Shot Attempt Save %`
- `xHigh Danger Unblocked Shot Attempt Save %`
- `High Danger Unblocked Shot Attempt Save % Above Expected`

---

# 📋 NHL_nhl-lineups

## 📌 Partido

- `matchTitle`: Nombre del juego. :contentReference[oaicite:1]{index=1}
- `awayTeam`: Visitante.
- `homeTeam`: Local.
- `awayRecord`: Récord visitante.
- `homeRecord`: Récord local.
- `lineOdds`: Línea de apuesta (moneyline).
- `overUnder`: Total de goles proyectado.

## 🧤 Porteros

- `awayGoalie.name`: Nombre.
- `awayGoalie.status`: Estado.
- `homeGoalie.name`: Nombre.
- `homeGoalie.status`: Estado.

## 👥 Jugadores (`awayPlayers` / `homePlayers`)

- `name`: Nombre del jugador.
- `position`: Posición (C, LW, RW, D, G).
- `section`: Línea o unidad (ej: POWER PLAY #1).
- `status`: Estado (OUT, IR, IR-LT, DTD).

---

# 💰 NHL_public-betting

## 📌 Partido

- `Game Time`: Hora del juego. :contentReference[oaicite:2]{index=2}
- `Away Team`: Equipo visitante (abreviado).
- `Home Team`: Equipo local (abreviado).
- `Away Team Full`: Nombre completo visitante.
- `Home Team Full`: Nombre completo local.

## 📉 Spread

- `Away Points`: Handicap visitante.
- `Away Odds`: Cuota visitante.
- `Home Points`: Handicap local.
- `Home Odds`: Cuota local.
- `Bets % Away`: % de apuestas en visitante.
- `Bets % Home`: % en local.

## 🎯 Totales

- `Over Points`: Línea de goles.
- `Over Odds`: Cuota over.
- `Under Points`: Línea under.
- `Under Odds`: Cuota under.
- `Bets % Over`: % apuestas over.
- `Bets % Under`: % apuestas under.

## 💵 Moneyline

- `Away Open`: Cuota inicial visitante.
- `Away Current`: Cuota actual visitante.
- `Home Open`: Cuota inicial local.
- `Home Current`: Cuota actual local.
- `Bets % Away`: % apuestas visitante.
- `Bets % Home`: % apuestas local.

---
