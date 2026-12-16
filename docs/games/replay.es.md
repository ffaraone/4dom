# Repetir una mano

La pestaña **Repetición** reproduce una mano registrada, jugada a jugada. Antes de cada jugada,
el jugador «piensa» durante el tiempo de reflexión registrado para esa jugada, así que las dudas
largas se notan. Úsala para ver cómo se desarrolla una mano, o para pararte en una posición y
comentarla.

![La pestaña de repetición](../screenshots/es/13-game-replay.png)

La repetición nunca cambia la partida: solo muestra las jugadas ya registradas en la pestaña
[**Juego**](play.md). Una partida con la preparación incompleta no se puede repetir.

## Los controles

| Botón                        | Tecla          | Hace                                               |
| ---------------------------- | -------------- | -------------------------------------------------- |
| :material-skip-previous: **Ir al principio** | ++home++ | vuelve a la mesa vacía, antes de la salida     |
| :material-step-backward: **Jugada anterior** | ++arrow-left++ | retrocede una jugada                       |
| :material-play: **Reproducir** / :material-pause: **Pausa** | ++space++ | inicia o detiene la reproducción |
| :material-step-forward: **Jugada siguiente** | ++arrow-right++ | avanza una jugada                         |
| :material-skip-next: **Ir al final**         | ++end++  | la posición final y el resultado                 |

Las teclas funcionan mientras la pestaña Repetición está abierta, salvo cuando escribes en una
casilla. ++r++ muestra u oculta todas las manos (consulta [Manos ocultas](#manos-ocultas)).

Bajo los botones:

- la **barra deslizante** lleva a cualquier posición: arrástrala, o haz clic en ella y usa las
  flechas;
- la **línea de tiempo** tiene una marca por jugada, del color de la pareja del jugador. Una
  marca discontinua es un paso, y un punto dentro de una marca es un tiempo de reflexión distinto
  de **N**. Haz clic en una marca para ir a la posición justo después de esa jugada;
- *Jugada 7 de 23* indica dónde estás.

## Qué se ve

Mientras un jugador piensa, su nombre parpadea en la mesa, y el panel indica quién está pensando,
con el nivel registrado (por ejemplo **L** *largo*) y una barra con los segundos que quedan.
Después, la ficha se desliza desde la mano del jugador hasta su sitio en la línea, y el panel
describe la jugada: *Bruno juega el 6-2 hacia Carla*. Un paso se anuncia junto al nombre del
jugador.

Al final de la mano, el panel muestra el resultado, como en la pestaña Juego: **¡Dominó!** o
**Partida cerrada**, la pareja ganadora, los puntos y los puntos que quedan en cada mano.

La reproducción se detiene sola cuando sales de la pestaña Repetición.

## Velocidad y tiempos {#velocidad-y-tiempos}

**Velocidad** fija lo rápido que va toda la repetición: **0,5×**, **1×**, **1,5×**, **2×** o
**4×**. A 2×, cada pausa y cada jugada duran la mitad.

A **1×**, la pausa antes de una jugada depende de su tiempo de reflexión:

| Tiempo de reflexión | Pausa a 1× (por defecto) |
| ------------------- | ------------------------ |
| **N** sin pensar    | 1 s |
| **S** corto         | 2 s |
| **M** medio         | 4 s |
| **L** largo         | 8 s |

Marca **Ritmo uniforme** para no tener en cuenta el tiempo de reflexión: todas las jugadas
esperan entonces la pausa de **N**. El nivel de reflexión se sigue mostrando mientras el
jugador piensa.

Abre **Tiempos** para cambiar las pausas (de 0 a 30 segundos cada una) y el **Tiempo de la
jugada**, lo que tarda una ficha en llegar a su sitio (de 0,2 a 3 segundos). **Volver a los
valores por defecto** recupera los valores de arriba y conserva la velocidad.

La velocidad y los tiempos **se guardan en tu cuenta**: se aplican a todas las partidas que
repitas, en cualquier dispositivo.

## Manos ocultas {#manos-ocultas}

La repetición respeta las [manos visibles](display.md#manos-visibles) elegidas en la pestaña
Presentación: una mano oculta se dibuja boca abajo, y cada ficha se ve solo cuando se juega. Así
se ve una mano desde el punto de vista de un jugador.

**Mostrar todas las manos** (o ++r++) enseña todas las manos un momento, por ejemplo para
comprobar una respuesta. No se guarda: las manos vuelven a ocultarse al hacer clic en **Volver a
ocultarlas** o al salir de la pestaña. El botón no aparece si todas las manos ya están a la
vista.

## Compartir una posición {#compartir-una-posicion}

Con la repetición en pausa, la dirección del navegador incluye la posición, por ejemplo
`…/games/…/replay?move=12`. **Copiar el enlace a esta jugada** la copia. Quien abra el enlace (y
pueda ver la partida) llega a la pestaña Repetición en esa jugada.

!!! note "Nota"
    El enlace solo funciona para quien puede ver la partida: su propietario, las personas con
    quienes está compartida y los administradores, o todo el mundo cuando está publicada.
    Consulta [Compartir una partida](../sharing/share.md).
