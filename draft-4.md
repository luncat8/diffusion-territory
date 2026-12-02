
## phase 4

implement in prototype/4/


consult with draft.txt for main design (do not copy paste whole main index and other not related to phase 4). it is separate prototype and current main is hallucinated by LLM and not fit current task. If found something useful pick only necessary that really need for this features.

use gas model without brownian motion and other stuff. 

ensure each color pair has buttons 'move' to border, 'attack', 'open' border

### spawn

#### spawn variants in settings

- each cell grow color when amount > threshold
constant grow (default) | linear ~ existing color | easy in easy out
- only player's territory grow only his color


### losses

losses proportional to ratio:
1R vs 1R => loss ratio dR : dR

adjustable coefficient in settings. i recommend default 2x ratio difference => 20% loss difference bonus to bigger player


losses of attacker bigger
adjustable coefficient in settings. i recommend default 20% defender bonus.

test :

1R-player1 attacker vs 0.5R-player2 defender

amount bonus: 20% for player1 because 1R/0.5R

defender bonus: 20% for player2 because defender state 

#### losses bonus map

2d noise map and button to view it.

map represent relief advantage.

i suggest range 0.5...1.5 where 1 mean no change. 1.5 mean 50% better.

- 1 single map field >1 good defense, <1 bad defense.
- 2nd map for reaction speed: >1 faster , <1 slower

### concentration attention movement

player choose target amount with live sliders, sum 100%.
example 
player G set slider against R 90%, so against B automatically move to 10%

next border of R start to emit attraction field that diffuse across G territory. and G slowly move by this diffusion coefficient. attraction field fade in time to not attract all G but remain some near B border. think how this should work.

if behavior set to defense it is not cross border to target player.
small amount of color (lower then reaction threshold) pass through border and never do reaction in any case to purpose of create gradient, in this case it also slowly fade over time to zero.

so per competitor player's color. Behavior-GUI single line
- slider
- checkbox isMove by competitor gradient. note 
- is border opened then color free pass through
- checkbox isAttack
- color highlight text our average amount in cell e.g. 0.8 G, red (or blue) - of neighbor's in their border cell e.g. 0.91 B
- current border length e.g. G-R 12 cells or 123.4 km. 
this depends on engine, some engines (like gpu) can't easy get cells or has low performance in such operation, so do best according to implementation.

### border

some settings to set how we determine border: by majority, other rules. what is current btw?


### storyline ~ design

cultural influence has some similar and difference vs war-games

towns territory on map has good defense in both.
cultural defense also good in some conservative rural areas, monastery, capital district, defense castles (we not call them war-defense-structures, bot some similar maybe worth to implement if found good for storyline and logical)
others like modern suburbs, trade centers, ports, universities, roads has low cultural defense.
