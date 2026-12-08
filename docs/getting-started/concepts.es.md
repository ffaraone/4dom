# Conceptos

4dom representa **una mano** de dominó internacional por parejas. El resto de esta guía usa los
términos siguientes.

## El juego de fichas y las manos

- Un juego **doble seis** tiene **28 fichas**, de la `0-0` a la `6-6`.
- Hay **cuatro jugadores** con **siete fichas** cada uno, así que se reparten todas las fichas.
- Una ficha se escribe con el número mayor primero: `6-4`, `3-3`, `1-0`. Al escribir fichas,
  4dom acepta también `4-6`, `64`, `6|4` y `6:4`.

## Asientos y parejas

Los jugadores ocupan cuatro **asientos**: **Sur**, **Este**, **Norte** y **Oeste**.

- El juego va en **sentido antihorario**: Sur → Este → Norte → Oeste → Sur.
- Los compañeros se sientan **enfrente**: Sur y Norte forman una pareja, Este y Oeste la otra.
- En las listas de jugadas, cada asiento se indica con su inicial (`S`, `E`, `N`, `O`) y un
  punto de color para la pareja (azul para Sur–Norte, rojo para Este–Oeste).

## La línea y sus dos extremos

La primera ficha es la **salida**. A partir de ahí, la línea de juego tiene dos **extremos
abiertos**. Una ficha puede jugarse en un extremo cuando uno de sus números coincide con ese
extremo. En la lista de jugadas, `6-5 → Carla` significa que la 6-5 se jugó en el extremo que
crece hacia Carla.

## Pasar

El jugador que no puede jugar ninguna ficha **pasa**. Por defecto, 4dom solo ofrece **Pasar**
cuando ninguna ficha casa.

## Cómo termina una mano {#como-termina-una-mano}

- **Dominó**: un jugador coloca su última ficha. Su pareja gana y se anota los puntos que quedan
  en **todas** las manos.
- **Partida cerrada**: cuatro pasos seguidos. Gana la pareja con menos puntos en la mano y se
  anota los puntos que quedan en todas las manos. Si las dos parejas tienen los mismos puntos,
  gana la pareja del jugador que salió (es la regla por defecto).

## Tiempo de reflexión {#tiempo-de-reflexion}

Cada jugada registra cuánto **pensó** el jugador antes de jugar. Las letras son las mismas en
todos los idiomas:

| Nivel | Significado | En la mesa                       |
| :---: | ----------- | -------------------------------- |
| **N** | sin pensar  | no se dibuja nada                |
| **S** | corto       | una pequeña marca **S**          |
| **M** | medio       | una pequeña marca **M**          |
| **L** | largo       | una pequeña marca **L**          |

El tiempo de reflexión es una ayuda didáctica. Muestra dónde dudó un jugador, o dónde una
decisión era difícil. Nunca cambia qué jugadas son legales. En la
[repetición](../games/replay.md#velocidad-y-tiempos), fija cuánto se para cada jugador antes de
su jugada.
