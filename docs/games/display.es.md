# Presentación y exportación

La pestaña **presentación** controla el aspecto de la mesa y exporta la posición actual como
imagen. La presentación se guarda con la partida y se puede cambiar en cualquier momento, incluso
con jugadas.

![La pestaña de presentación](../screenshots/es/05-game-display.png)

## Opciones

| Opción                                                     | Efecto                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Tema**                                                   | tapete `verde`, `azul`, `madera` o `papel` (claro, bueno para imprimir)  |
| **Ancho / alto de la mesa**                                | Tamaño de la mesa, medido en anchos de ficha                             |
| **mostrar las manos alrededor de la mesa**                 | Dibuja las fichas que le quedan a cada jugador junto a su asiento        |
| **mostrar los nombres de los jugadores**                   | Rotula los asientos con los nombres de los jugadores                     |
| **numerar las fichas en orden de juego**                   | Un número pequeño en cada ficha indica cuándo se jugó                    |
| **doblar la línea automáticamente en el borde**            | Desactívalo para mantener la línea recta salvo donde fuerces un giro     |

La nota bajo las opciones indica las fichas con un giro **forzado** o **prohibido** (consulta
[Ajustar los giros](play.md#ajustar-los-giros)). Haz clic en **quitar** para eliminarlos todos.

Las marcas del tiempo de reflexión (S/M/L) se dibujan junto a las fichas, con una leyenda en el
idioma de la interfaz bajo la mesa. Las letras no se traducen.

## Exportar

En **Exportar**:

- **SVG**: una imagen vectorial. Se ve nítida a cualquier tamaño y es la mejor opción para libros
  y maquetas de impresión.
- **PNG**: un mapa de bits a 3 veces la resolución de pantalla, para presentaciones,
  documentos y chats.

La exportación muestra **la posición que hay en pantalla**. Para ilustrar una posición anterior,
usa **Deshacer la última jugada** hasta llegar a ella, exporta y vuelve a jugar las jugadas.

![Una posición exportada](../screenshots/es/09-table-export-like.png)
