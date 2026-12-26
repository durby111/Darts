/* app.mjs fills this in. It is all the Omni code can see or do in V3's scorer:
   R, Bot     V3's rules and bot modules
   game()     the match in memory, or undefined
   onMatch()  the match screen is showing
   session()  the saved match record around game(); save() stores it (player accounts)
   setupType() the game being set up, or null
   darts()    darts already in this turn (a Bed is three)
   dart(fn)   one undoable change to the current turn, saved and drawn
   turn(kind) end the turn: 'enter', 'miss' or 'bust' */
export const scorer = {};
