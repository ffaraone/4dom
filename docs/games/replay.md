# Replaying a hand

The **Replay** tab plays a recorded hand back, move by move. Before each move, the player
"thinks" for as long as the thinking time recorded for that move, so long hesitations stand
out. Use it to watch a hand unfold, or to stop on a position and discuss it.

![The replay tab](../screenshots/13-game-replay.png)

The replay never changes the game: it only shows the moves already recorded in the
[**Play**](play.md) tab. A game whose setup is not complete cannot be replayed.

## The controls

| Button                       | Key            | Does                                               |
| ---------------------------- | -------------- | -------------------------------------------------- |
| :material-skip-previous: **Go to start** | ++home++       | back to the empty table, before the opening move   |
| :material-step-backward: **Step back**   | ++arrow-left++ | one move back                                      |
| :material-play: **Play** / :material-pause: **Pause** | ++space++ | start or stop the playback          |
| :material-step-forward: **Step forward** | ++arrow-right++ | one move forward                                  |
| :material-skip-next: **Go to end**       | ++end++        | the final position and the result                  |

The keys work while the Replay tab is open, except while you type in a box. ++r++ shows or
hides every hand (see [Hidden hands](#hidden-hands)).

Under the buttons:

- the **slider** moves to any position: drag it, or click it and use the arrow keys;
- the **timeline** has one mark per move, in the colour of the player's pair. A dashed mark is
  a pass, a dot inside a mark is a thinking time other than **N**. Click a mark to jump to the
  position right after that move;
- *Move 7 of 23* tells you where you are.

## What you see

While a player thinks, their name pulses on the table, and the panel says who is thinking,
with the recorded level (for example **L** *large*) and a countdown bar with the seconds left.
Then the tile slides from the player's hand to its place on the line, and the panel describes
the move: *Bruno plays 6-2 towards Carla*. A pass is announced next to the player's name.

At the end of the hand, the panel shows the result, as in the Play tab: **Domino!** or
**Blocked game**, the winning pair, the points and the pips left in each hand.

Playback stops by itself when you leave the Replay tab.

## Speed and timing

**Speed** sets how fast the whole replay runs: **0.5×**, **1×**, **1.5×**, **2×** or **4×**.
At 2×, every pause and every move takes half as long.

At **1×**, the pause before a move depends on its thinking time:

| Thinking time | Pause at 1× (default) |
| ------------- | --------------------- |
| **N** no thinking | 1 s |
| **S** short       | 2 s |
| **M** mid         | 4 s |
| **L** large       | 8 s |

Tick **Uniform pace** to ignore the thinking time: every move then waits the **N** pause. The
thinking level is still shown while the player thinks.

Open **Timing** to change the pauses (0 to 30 seconds each) and the **Move time**, the time a
tile takes to reach its place (0.2 to 3 seconds). **Reset to defaults** restores the values
above and keeps the speed.

Speed and timing are **saved with your account**: they apply to every game you replay, on any
device.

## Hidden hands

The replay follows the [visible hands](display.md#visible-hands) chosen in the Display tab: a
hidden hand is drawn face down, and you see each tile only when it is played. This is the way
to watch a hand from one player's point of view.

**Reveal all hands** (or ++r++) shows every hand for a moment, for example to check an
answer. It is not saved: the hands are hidden again when you click **Hide them again** or leave
the tab. The button does not appear when every hand is already visible.

## Share a position

When the replay is paused, the address in the browser includes the position, for example
`…/games/…/replay?move=12`. **Copy link to this move** copies it. Whoever opens the link (and
can see the game) lands on the Replay tab at that move.

!!! note
    The link works only for people who can see the game: its owner, the people it is shared
    with and administrators, or everyone once it is published. See
    [Sharing a game](../sharing/share.md).
