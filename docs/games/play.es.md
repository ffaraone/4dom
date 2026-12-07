# Registrar las jugadas

La pestaña **juego** registra la mano jugada a jugada, desde la salida hasta el final.

![La pestaña de juego](../screenshots/es/03-game-play.png)

El panel indica a quién le toca y los dos extremos abiertos, por ejemplo
*Carla (Norte) juega · extremos abiertos 2 / 5*. En la mesa, una flecha señala al jugador que
tiene el turno y los extremos abiertos aparecen resaltados.

## Registrar una jugada

1. **Elige el tiempo de reflexión** de la jugada: **N** sin pensar, **S** corto, **M** medio,
   **L** largo. Consulta [Tiempo de reflexión](../getting-started/concepts.md#tiempo-de-reflexion).
2. **Elige la ficha**, de una de estas dos maneras:
    - haz clic en una ficha de la mano del jugador que tiene el turno. Si solo cabe de una
      manera, se juega enseguida. Si cabe en los dos extremos y estos muestran números
      distintos, haz clic en la mesa en el extremo que quieras, **o**
    - haz clic en uno de los **botones de jugada** que hay bajo los botones del tiempo de
      reflexión. `5-1 → 5` significa «jugar la 5-1 en el extremo que muestra el 5».
3. La jugada se guarda y el turno pasa al jugador siguiente, en sentido antihorario.

Cuando los dos extremos muestran el mismo número, la ficha va al extremo **más cercano al
jugador**: el resultado es el mismo en cualquiera de los dos, así que no hay nada que elegir.

### Jugadas sin elección

Cuando el jugador tiene **una sola jugada posible** (una ficha que solo cabe de una manera, o
pasar porque no le cabe nada), no hay nada que pensar: los botones del tiempo de reflexión se
desactivan y la jugada se registra con **N**.

Solo se ofrecen jugadas legales. No se puede jugar una ficha que el jugador no tiene, ni una
ficha que no casa con ningún extremo.

### La salida

El primer jugador puede jugar cualquier ficha. La ficha de salida se coloca en la mesa
automáticamente. Consulta las [Reglas de la mesa](../reference/table-rules.md) para ver cómo se
coloca.

### Pasar

Cuando el jugador que tiene el turno no tiene ninguna ficha que case, el panel ofrece
**Pasar**. Un paso obligado no tiene tiempo de reflexión (consulta
[Jugadas sin elección](#jugadas-sin-eleccion)). Si las reglas permiten pasar con una ficha que
cabe, elige antes el tiempo de reflexión: una larga duda antes de pasar también merece quedar
registrada.

## La lista de jugadas

Bajo los botones, **Jugadas** muestra todas las jugadas en orden: número, color de la pareja,
tiempo de reflexión, asiento y ficha, y el jugador hacia el que se jugó la ficha.

Para **cambiar el tiempo de reflexión** de una jugada anterior, haz clic en su marca (N/S/M/L) en
la lista. Cada clic pasa al nivel siguiente. No cambia nada más de la partida. Las jugadas sin
elección no tienen tiempo de reflexión, así que su marca no se puede cambiar.

## Deshacer y borrar {#deshacer-y-borrar}

- **Deshacer la última jugada** elimina la jugada más reciente.
- **Borrar** elimina **todas** las jugadas, después de confirmar. La preparación vuelve a estar
  desbloqueada.

## Final de la mano

Cuando la mano termina, el panel muestra el resultado:

- **¡Dominó!**, con el jugador y la pareja que ganan, o
- **Partida cerrada**, con los puntos que quedan en cada mano.

También muestra los puntos anotados. Consulta
[Cómo termina una mano](../getting-started/concepts.md#como-termina-una-mano).

![Una mano terminada y cerrada, con el tema papel](../screenshots/es/06-game-finished-paper.png)

## Ajustar los giros de la mesa {#ajustar-los-giros}

Cuando la línea llega al borde de la mesa, gira automáticamente. Para cambiar dónde gira, haz
clic en una ficha **de la mesa**:

1. primer clic: **forzar** un giro antes de esa ficha,
2. segundo clic: **prohibir** un giro antes de esa ficha,
3. tercer clic: volver al giro **automático**.

Estas elecciones se guardan con la partida, así que la misma figura se puede volver a generar
más adelante.
