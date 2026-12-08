# Presentación y exportación

La pestaña **Presentación** controla el aspecto de la mesa y exporta la posición actual como
imagen. La presentación se guarda con la partida y se puede cambiar en cualquier momento, incluso
con jugadas.

![La pestaña de presentación](../screenshots/es/05-game-display.png)

## Opciones

| Opción                                                     | Efecto                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Tema**                                                   | tapete *Verde*, *Azul*, *Madera* o *Papel* (claro, bueno para imprimir)  |
| **Ancho / alto de la mesa**                                | Tamaño de la mesa, medido en anchos de ficha                             |
| **Mostrar las manos alrededor de la mesa**                 | Dibuja las fichas que le quedan a cada jugador junto a su asiento        |
| **Mostrar los nombres de los jugadores**                   | Rotula los asientos con los nombres de los jugadores                     |
| **Numerar las fichas en orden de juego**                   | Un número pequeño en cada ficha indica cuándo se jugó                    |
| **Doblar la línea automáticamente en el borde**            | Desactívalo para mantener la línea recta salvo donde fuerces un giro     |

La nota bajo las opciones indica las fichas con un giro **forzado** o **prohibido** (consulta
[Ajustar los giros](play.md#ajustar-los-giros)). Haz clic en **quitar** para eliminarlos todos.

Las marcas del tiempo de reflexión (S/M/L) se dibujan junto a las fichas, con una leyenda en el
idioma de la interfaz bajo la mesa. Las letras no se traducen.

## Manos visibles {#manos-visibles}

Con **Mostrar las manos alrededor de la mesa** activado, eliges qué manos se dibujan **boca
arriba**. Una mano oculta se dibuja con el reverso de las fichas, así que se sigue viendo
cuántas fichas le quedan al jugador. Las fichas ya jugadas se ven siempre en la mesa.

En **Manos visibles**:

- **Todas** o **Ninguna** muestra u oculta todas las manos;
- **Vista de…** muestra la mano de un solo jugador: la mesa tal como la ve ese jugador;
- **Pareja…** muestra las manos de una pareja, el jugador y su compañero;
- las cuatro casillas, una por asiento, ajustan cada mano por separado.

La elección se guarda con la partida. Se aplica a la pestaña Presentación, a las exportaciones
y a la [repetición](replay.md#manos-ocultas). Las pestañas **Preparación** y **Juego** muestran
siempre todas las manos, para que puedas introducir fichas y registrar jugadas.

**Mostrar todas las manos** enseña todas las manos un momento, sin cambiar la elección guardada:
por ejemplo, pregunta a tus alumnos qué jugarían y luego muestra la respuesta. Mientras las
manos estén a la vista, las exportaciones también las muestran. **Volver a ocultarlas**, o salir
de la pestaña, las oculta.

## Exportar

En **Exportar**:

- **SVG**: una imagen vectorial. Se ve nítida a cualquier tamaño y es la mejor opción para libros
  y maquetas de impresión.
- **PNG**: un mapa de bits a 3 veces la resolución de pantalla, para presentaciones,
  documentos y chats.

La exportación muestra **la posición que hay en pantalla**. Para ilustrar una posición anterior,
usa **Deshacer la última jugada** hasta llegar a ella, exporta y vuelve a jugar las jugadas.
Para solo *ver* una posición anterior, sin cambiar nada, usa la pestaña
[Repetición](replay.md).

![Una posición exportada](../screenshots/es/09-table-export-like.png)
