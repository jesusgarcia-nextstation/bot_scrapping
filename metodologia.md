# METODOLOGÍA ANALÍTICA DE PREDICCIÓN NHL

## FASE 1: EVALUACIÓN DE PORTERÍA

1. **Cálculo de Diferencial:** SV% Local - SV% Visitante.
   - > +0.020: Pick Local (Confianza Alta).
   - < -0.020: Pick Visitante (Confianza Alta).
2. **Falta de Ranking:** Si el campo `ranking` está vacío, el peso del análisis recae 100% en el `SV%` de la temporada y el `GAA`.

## FASE 2: ANÁLISIS DE LESIONES

1. Identificar jugadores en `Section: POWER PLAY #1`.
2. Si falta el centro titular (C) o el defensa clave (D), reducir la expectativa de goles de ese equipo en 0.75 puntos.

## FASE 3: FILTRO CONTRARIAN (ANTI-PÚBLICO)

1. Si el público (`Bets %`) está masivamente en un lado (>75%) pero los datos de portería (SV%) dicen lo contrario, el pick debe ser la **OPOSICIÓN** (Valor Sharp).

## FASE 4: ESCALA DE CONFIANZA

- **5 ⭐:** Todo coincide (Porteros confirmados + Diferencial SV% + Movimiento de cuotas a favor).
- **1 ⭐:** Datos incompletos en JSON o porteros suplentes no confirmados.
