# Preparar una mano

La pestaña **Preparación** define la posición inicial: quién juega, qué fichas tiene y quién sale.

![La pestaña de preparación](../screenshots/es/07-game-setup-editor.png)

## 1. Pon nombre a los jugadores

Cada asiento (Sur, Este, Norte, Oeste) tiene una tarjeta con un campo para el nombre y un
contador de las fichas que tiene el jugador (`7/7` cuando está completa). Sur y Norte son
compañeros, igual que Este y Oeste.

## 2. Elige quién sale

Marca **Sale** en la tarjeta del jugador que coloca la primera ficha.

## 3. Da siete fichas a cada jugador

Puedes introducir las fichas de dos maneras, y combinarlas:

- **Escribirlas** en el cuadro de un jugador, separadas por espacios, por ejemplo
  `6-6 6-4 5-3 3-3 2-1 1-0 0-0`.
- **Hacer clic en la paleta**: haz clic en la tarjeta de un jugador para seleccionarla y luego
  en las fichas de la paleta de 28 para dárselas. Otro clic se la quita. Una ficha que ya tiene
  alguien aparece teñida con el color de ese jugador.

La vista previa de la mesa se actualiza mientras escribes. **Repartir al azar** llena las cuatro
manos de una vez.

## 4. Guarda

Haz clic en **Guardar preparación**. 4dom comprueba que:

- cada jugador tiene exactamente **siete** fichas,
- ninguna ficha aparece dos veces,
- se han repartido las **28** fichas.

Si algo falla, verás el motivo, por ejemplo *La ficha 6-4 está en la mano de Sur y en la de
Este.* **Descartar** deshace los cambios sin guardar.

## Cuando la preparación está bloqueada

![Preparación bloqueada mientras hay jugadas](../screenshots/es/04-game-setup-frozen.png)

Cuando se ha jugado al menos una jugada, los nombres de los jugadores, las manos y el jugador
que sale quedan **bloqueados**, para que las jugadas registradas sigan siendo válidas. Para
cambiarlos, haz clic en **Borra las jugadas** en el aviso. Esto elimina todas las jugadas, así
que asegúrate de que ya no las necesitas.
