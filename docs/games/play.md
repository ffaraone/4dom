# Recording the moves

The **Play** tab records the hand move by move, from the opening tile to the end.

![The play tab](../screenshots/03-game-play.png)

The panel shows whose turn it is and the two open ends, for example
*Carla (North) to play · open ends 2 / 5*. On the table, an arrow marks the current player and
the open ends are highlighted.

## Recording a move

1. **Pick the thinking time** for this move: **N** no thinking, **S** short, **M** mid,
   **L** large. See [Thinking time](../getting-started/concepts.md#thinking-time).
2. **Choose the tile**, in one of two ways:
    - click a tile in the current player's hand. When it fits in only one way it is played at
      once. When it fits both ends and they show different numbers, click the end you want on
      the table, **or**
    - click one of the **move chips** under the thinking-time buttons. `5-1 → 5` means "play
      the 5-1 on the end showing 5".
3. The move is saved and the turn passes to the next player, counter-clockwise.

When both ends show the same number, a tile that fits goes to the end **nearest the player**:
the result is the same on either end, so there is nothing to choose.

### Moves without a choice

When the player has **a single possible move** (one tile that fits in one way only, or a pass
because nothing fits), there is nothing to think about: the thinking-time buttons are disabled
and the move is recorded with **N**.

Only legal moves are offered. You cannot play a tile the player does not hold, or a tile that
does not match an end.

### The opening move

The first player may play any tile. The opening tile is placed on the table automatically. See
[Table rules](../reference/table-rules.md) for how it is placed.

### Passing

When the current player has no tile that fits, the panel offers **Pass**. A forced pass has no
thinking time (see [Moves without a choice](#moves-without-a-choice)). When the rules allow
passing with a playable tile, pick the thinking time first: a long hesitation before a pass is
worth recording too.

## The move list

Under the buttons, **Moves** lists every move in order: number, pair colour, thinking time,
seat and tile, and the player towards whom the tile was played.

To **change the thinking time** of a past move, click its badge (N/S/M/L) in the list. Each click
moves to the next level. Nothing else about the game changes. Moves without a choice have no
thinking time, so their badge cannot be changed.

## Undo and reset

- **Undo last move** removes the most recent move.
- **Reset** removes **all** moves, after you confirm. The setup is unlocked again.

## End of the hand

When the hand ends, the panel shows the result:

- **Domino!** with the winning player and pair, or
- **Blocked game**, with the pips left in each hand.

It also shows the points scored. See
[How a hand ends](../getting-started/concepts.md#how-a-hand-ends).

![A finished, blocked hand in the paper theme](../screenshots/06-game-finished-paper.png)

## Adjusting bends on the table

When a line reaches the edge of the table, it bends automatically. To change where it bends,
click a tile **on the table**:

1. first click: **force** a bend before this tile,
2. second click: **forbid** a bend before this tile,
3. third click: back to **automatic**.

These choices are saved with the game, so the same figure can be produced again later.
