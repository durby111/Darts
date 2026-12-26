export const games=[
 {
  "id": "brisket",
  "label": "Brisket",
  "sub": "1–6 + Bull",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Default: 1–6 plus Bull with points. Pick a start from 1 to 15 for six consecutive targets (for example 7–12, 13–18 or 15–20), with optional Bull. Three marks close a target; excess marks score its face value while an opponent remains open. Close everything with equal or more points to win. Points can be disabled for a closure race."
 },
 {
  "id": "301",
  "label": "301",
  "sub": "Double out",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 301. Each turn, subtract what you threw. Reach exactly 0 to win — your last dart must match the out rule (default: a double). Go below 0 and the turn is a bust."
 },
 {
  "id": "501",
  "label": "501",
  "sub": "Standard",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 501. Each turn, subtract what you threw. Reach exactly 0 to win — your last dart must match the out rule (default: a double). Go below 0 and the turn is a bust."
 },
 {
  "id": "701",
  "label": "701",
  "sub": "Long form",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 701. Same rules as 501: subtract each turn, reach exactly 0, finish per the out rule. More points = longer game."
 },
 {
  "id": "801",
  "label": "801",
  "sub": "Endurance",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 801. Same rules as 501: subtract each turn, reach exactly 0, finish per the out rule. Great for teams."
 },
 {
  "id": "901",
  "label": "901",
  "sub": "Marathon",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 901. Same rules as 501: subtract each turn, reach exactly 0, and finish per the selected out rule. Built for long matches and teams."
 },
 {
  "id": "1101",
  "label": "1101",
  "sub": "Team marathon",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 1101. Subtract each turn and reach exactly 0 under the selected out rule. A long-format game especially suited to rotating teams."
 },
 {
  "id": "1501",
  "label": "1501",
  "sub": "Ultra marathon",
  "engine": "x01",
  "category": "x01",
  "rules": "Start at 1501. Standard X01 rules apply: subtract each turn, avoid going below 0, and reach exactly 0 under the selected out rule."
 },
 {
  "id": "cricket",
  "label": "Cricket",
  "sub": "15–20 + Bull",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Mark 15–20 and Bull: single = 1 mark, double = 2, triple = 3. Three marks closes a number. Hitting your closed number scores points while any opponent still has it open. Close everything with equal or more points to win."
 },
 {
  "id": "spanish",
  "label": "Spanish",
  "sub": "20→10",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Standard cricket marks and points, but on the numbers 20 down to 10 (Bull optional). More numbers to close = longer, more open game."
 },
 {
  "id": "bullshit",
  "label": "Bullshit",
  "sub": "10-1",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Single = 1 mark, double = 2, triple = 3; three marks closes a target. Targets are 10 down to 1, with Bull optional. With points enabled, excess marks score while an opponent has the target open; close everything with equal or more points to win. With points disabled, close every target first."
 },
 {
  "id": "minnesota",
  "label": "Minnesota",
  "sub": "Cricket variant",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Standard cricket 15–20 + Bull, plus extra rows: Triples, Doubles, and 3-in-a-bed. With the Omni, a \"Cricket numbers only\" setting decides whether those count on 15–20 and Bull or on any number. Each row needs 3 marks to close; open rows score points like cricket numbers. Cutthroat option: excess marks and special-row scores penalize each opponent with that row open. Close every row and have the lowest or tied-lowest score to win; at least two players or teams."
 },
 {
  "id": "chaos",
  "label": "Chaos Cricket",
  "sub": "Random targets",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Standard cricket rules — 3 marks to close, points on numbers your opponent has open — but the 6 numbers are drawn at random each game (Bull always plays). Play Again re-rolls the board."
 },
 {
  "id": "quickie",
  "label": "Cricket Quickie",
  "sub": "10 rounds",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Play standard Cricket on 15–20 + Bull, but only for 10 rounds and with no point-spread cap. A normal close-and-points win can end it early; at the limit, most board marks wins, then points break the tie."
 },
 {
  "id": "cutthroat",
  "label": "Cut-Throat",
  "sub": "Lowest score wins",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Close 15–20 + Bull normally. Once you close a target, extra hits add points to every opponent who still has it open — not to you. Close the whole board with the lowest or tied-lowest score to win."
 },
 {
  "id": "wildcard",
  "label": "Wild Card",
  "sub": "Targets keep changing",
  "engine": "cricket",
  "category": "cricket",
  "rules": "Standard Cricket scoring on six random numbers from 7–20 plus Bull. After every turn, each number nobody has marked changes to a new value. As soon as anyone marks a number, that row locks for the rest of the game. Bull is always fixed."
 },
 {
  "id": "hammer",
  "label": "Hammer Cricket",
  "sub": "Don’t miss",
  "engine": "target",
  "category": "cricket",
  "minPlayers": 2,
  "maxPlayers": 4,
  "rules": "Rounds target 20, 19, 18, Wild, 17, 16, 15, Wild. A hit scores its segment value × dart position (×1, ×2, ×3); the final round uses ×1, ×3, ×5. Miss all three and subtract triple the target. Highest score wins."
 },
 {
  "id": "teamhammer",
  "label": "Team Hammer",
  "sub": "2 vs 2",
  "engine": "target",
  "category": "cricket",
  "requiresTeamMode": true,
  "rules": "Two teams of two play Hammer Cricket. Team members alternate full turns and share one total. Hits use the normal Hammer dart-position multipliers; an all-miss turn subtracts triple the target from that team. Highest team score wins."
 },
 {
  "id": "chicago",
  "label": "Chicago",
  "sub": "Best of 3",
  "engine": "special",
  "category": "party",
  "rules": "A match of three legs: Cricket, 301 and 501. The loser of each leg picks the next game. First to win 2 legs takes the match."
 },
 {
  "id": "121",
  "label": "121 Duel",
  "sub": "Duel / Split / HighScore / Co-op",
  "engine": "special",
  "category": "x01",
  "rules": "Check out from 121 by double-out before the dart limit. Duel: either winner raises the shared next-leg start; without a checkout it drops by the selected penalty. Split: each player tracks their own starting target; the winner rises and the others fall. HighScore: independent targets with a four-point loss penalty and a minimum of 2. Co-op: two throwers alternate visits on one remaining score and shared dart allowance; a checkout raises the next start without a loss deduction. The checkout increase is adjustable. Most legs won decides competitive play; Co-op records shared team wins and individual checkouts."
 },
 {
  "id": "baseball",
  "label": "Baseball",
  "sub": "9 innings",
  "engine": "target",
  "category": "numbers",
  "rules": "9 innings. Each inning, throw 3 darts at that inning’s number (1–9): single = 1 run, double = 2, triple = 3. Highest run total after 9 innings wins."
 },
 {
  "id": "bermuda",
  "label": "Bermuda",
  "sub": "Triangle",
  "engine": "target",
  "category": "numbers",
  "rules": "Work through the target list, 3 darts per stage. Hits score face × multiplier. Miss a stage with all three darts and your total is CUT IN HALF. Highest score at the end wins."
 },
 {"id": "100dash", "label": "100 Meter Dash", "sub": "Race across the board", "engine": "dash", "category": "numbers", "minPlayers": 1, "maxPlayers": 4, "rules": "Race across eleven exact segments from one Double to the opposite Double. Random Route or choose any starting number 1\u201320; everyone races the same route. Hit the exact segment in order to advance; a wrong bed consumes a dart. Three darts per visit, first to complete wins. Omni needs a valid radial reading to distinguish inner and outer singles; undo and manually confirm an unreadable bed."},
 {
  "id": "golf",
  "label": "Golf",
  "sub": "18 holes",
  "engine": "target",
  "category": "numbers",
  "rules": "18 holes (numbers 1–18), up to 3 darts per hole. Triple = 1 stroke, double = 2, single = 3, miss = 5. Lowest total strokes wins."
 },
 {
  "id": "shanghai",
  "label": "Shanghai",
  "sub": "S+D+T = win",
  "engine": "target",
  "category": "numbers",
  "rules": "Rounds 1→7 — only the round’s number scores (face × multiplier). Hit a Single + Double + Triple of it in ONE turn for an instant Shanghai win; otherwise highest total after the last round wins."
 },
 {
  "id": "countup",
  "label": "Count Up",
  "sub": "8 rounds",
  "engine": "score",
  "category": "party",
  "rules": "Everyone starts at 0 and plays 8 rounds of 3 darts. Enter each turn’s total; every segment scores its normal value. Highest score after all players finish round 8 wins."
 },
 {
  "id": "gotcha",
  "label": "Gotcha!",
  "sub": "Race to 301",
  "engine": "score",
  "category": "party",
  "minPlayers": 2,
  "maxPlayers": 4,
  "rules": "Be first to reach exactly 301. Land on an opponent’s exact score to bomb that player back to 0. If a turn takes you over 301, subtract the amount you exceeded 301 from the score you had before that turn; overshoots do not trigger bombs."
 },
 {
  "id": "sharktank",
  "label": "Shark Tank",
  "sub": "Escalating challenge",
  "engine": "score",
  "category": "party",
  "minPlayers": 2,
  "maxPlayers": 8,
  "rules": "Each three-dart visit must beat the standing score; ties fail. The first visit sets the target. A failed visit earns one strike and resets the target for the next surviving player. Bulls score 0. Choose 1–6 strikes; last survivor wins."
 },
 {
  "id": "tictactoe",
  "label": "Tic Tac Toe",
  "sub": "Claim 3 in a row",
  "engine": "tictactoe",
  "category": "party",
  "minPlayers": 2,
  "maxPlayers": 2,
  "rules": "In the default mode, Bull is the center of a 3×3 board; eight random numbers fill the other squares. Cricket numbers uses 15–20 and Bull, plus two distinct repeats, in random positions. Minnesota mode places Bed in the center and Bull, Doubles, Triples and five cricket numbers around it. A double or triple on a cricket number credits the normal target or one special mark, never both. Three matching cricket darts can count one Bed mark instead. Single = 1 mark, Double = 2, Triple = 3 (Bull = 1/2). Four marks claims a square. First to claim 3 in a row wins; a full Cats board goes to the player with more squares."
 },
 {
  "id": "robinhood",
  "label": "Robin Hood",
  "sub": "Bulls worth 100/200",
  "engine": "target",
  "category": "numbers",
  "rules": "Throw 3 darts at the bull for 10 rounds. Each Outer Bull scores 100 and each Inner Bull scores 200; misses score nothing. Highest total after every player completes round 10 wins."
 },
 {
  "id": "doubledown",
  "label": "Double Down",
  "sub": "Doubles → Cricket → D1",
  "engine": "doubledown",
  "category": "cricket",
  "rules": "First hit two random doubles from D2–D14. Then close 15–20 with standard marks (Single 1, Double 2, Triple 3); there are no points or Bulls. Once all six close, hit Double 1 to win."
 },
 {
  "id": "teamcricket",
  "label": "Team Cricket/400",
  "sub": "Official 2 vs 2",
  "engine": "teamcricket",
  "category": "cricket",
  "requiresTeamMode": true,
  "rules": "Exactly 2 vs 2. Each person owns marks, but partners share a score. Both partners must close a target before either scores on it. The lead is capped at 400 points. Traditional rules require both partners to close the board; New rules require one."
 }
]
