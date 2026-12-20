# 四位对手的招式动作

在[神态与教学动作](./expressions.md)的基础上，用内置 ImageGen 参考图编辑模式改绘项目提供的四张表情表，保留角色装束、底色和剪纸色块。每张动作表是 4 列 2 行，先上行再下行，从左到右。发布尺寸和 WebP 编码参数见[发布用图集](./README.md#发布用图集)。

| 动作表 | 上排 | 下排 |
| --- | --- | --- |
| [西索](./hisoka-actions.webp) | 指间展牌、甩腕飞牌、屈指弹币、指间牵线 | 拉线弹石、揭起假象、托腮端详、垂眼洗牌 |
| [团长](./chrollo-actions.webp) | 会心展书、垂眸翻页、反握短刀、唤出游鱼 | 借火出掌、合书敛目、指尖操偶、书脊横击 |
| [炸弹魔](./genthru-actions.webp) | 含笑伸手、突进掌击、噤声示意、掌心蓄火 | 双掌蓄火、贴掌引爆、转身肘击、推镜审视 |
| [磊扎](./razor-actions.webp) | 托球迎战、挥臂发球、举球重扣、并臂接球 | 亮管理员卡、指向场内、凝视决胜球、竖拇指喝彩 |

## 在游戏里查看

角色图鉴中选中已解锁的角色，点「动作」逐格查看。旅途中遇到西索、团长或炸弹魔，选择回答后会根据选项做出回应。磊扎保留灯塔球场的两阶段流程。

[招式表](../roster.js)中的 `poses` 按玩家需要输入的先后排列，索引映射见 [art.js](../art.js)。合计 50 招，包括磊扎的四张管理员卡和决胜球。其中 45 招有可见动作，5 招隐身时只显示残影。[战斗画面](../Combat.jsx)按开场、出招、连按、判定和交锋选取姿态。按对第一个键后才切到下一格，按错或超时会直接反馈。低体力与铠甲吸收伤害时保留原有的神态反馈。短促的出手准备仅在系统允许动效时播放，不改变判定时间。

- 西索的「暗藏念线」先托腮观察。第一下「练」后露出念线，玩家看破时他又托起下巴。
- 团长在「密室游鱼」和「一撮火药」前都垂眸翻书。「缠」过后才见游鱼或掌火，守住招式后他合上书。
- 炸弹魔的「倒计时标记」由噤声转为亮出火星。「掌心引爆」和「双掌爆破」从同一个起手分出两个动作。
- 磊扎举球重扣，接住球后会竖拇指称赞。第二阶段亮出管理员卡，决胜球睁眼注视玩家。

## 图像编辑提示词

以下通用段落与对应的角色分镜按顺序合用。炸弹魔的手型精修单独执行。

```text
Adapt the ATTACHED game's original character sheet into a matching sheet of eight ACTING poses, for this same supplied game character. Edit the source in place, preserving the EXACT canvas ratio 2:1, EXACTLY FOUR equal columns by TWO equal rows, eight contiguous perfectly square bust portraits. Each panel remains a square with no gaps, borders, outlines, gutters, dividers, lettering or numbers. Match the provided picture precisely: same facial identity, color palette, flat vivid background, occasional four-point star, nose, clothes and hair geometry. Extremely simple, graphic flat cut-paper silhouettes, mostly SOLID colors, never outline the head, body or props in black, no texture or gradients. Keep all eight heads consistent, close to the original size, eye line a bit above the middle, showing more shoulder, arms and hands for physically convincing and distinct poses at game scale. Emphasize changes to head tilt, expression, torso, asymmetrical arm action in each cell. Keep ALL eyes, hair, hero prop and fingertips safely INSIDE each cell. No detached hands, no extra limbs, no adjacent cell spilling in or color paneling. Hands should be well formed but very simple. Keep face legible and unobstructed at thumbnail size. Main prop or action should be on viewer LEFT if possible, away from the lower right margin. NO other character or scenery. No writing, no tile labels. Each of the eight squares contains one bust of the same man from this input.

```

### 西索

以[现行表情表](./hisoka.webp)为输入，输出[动作表](./hisoka-actions.webp)。

```text
The unflappable sleight of hand magician. Pink swept hair with lavender accent, elegant very slim gold eyes, hot pink star on viewer LEFT cheek, ONE blue-green teardrop on viewer RIGHT cheek, tiny knowing smirk, pink collar, yellow armholes and violet diamond on his white vest. Keep both face marks in the right colors and positions in every frame. His eyes stay lazily amused in every cell, even under pressure. His elegant bare fingers are long and precise. Deep purple ground exactly as supplied. All his poker cards are white with a single red diamond or black spade and no letters.
TOP ROW left to right:
1. Slight head tilt, half smile, holding a fan of three white playing cards upright beside his left cheek, pinched by their bottom corners.
2. Wrist flicks forward with index and middle fingers extended toward us releasing a single tilted white playing card in foreshortening at viewer left. Sharp sideways golden glance with a lean forward and narrow white grin.
3. Mid coin trick. One clearly visible small gold coin spinning above a flicking thumb and curled forefinger. He looks at it from the corner of his eyes. Confident small smile.
4. Crooked pinky and index finger drawing a delicate elastic bubblegum-pink thread taut between them. He looks at the thread, head dipping a little, one brow raised, slight smile. One hand ONLY.
BOTTOM ROW:
5. He pulls a pink elastic strand back by his shoulder with pinched fingertips, snapping a small angular grey stone tied to the glowing pink strand toward the viewer at the lower left. Low focused eyes and a predatory smirk.
6. Lifting a small thin gauzy white handkerchief between thumb and finger to his cheek as a deceptive magic trick. Arched eyebrow, playful sly look, visible face.
7. One elbow low, his long index finger resting lightly against his own chin in idle appreciation, head cocked, gentle half-lidded delighted sidelong gaze, longer slanted smile. No prop.
8. His gaze drops to his two hands shuffling a small deck of white playing cards in front of his chest, two staggered packets in motion, card faces have a single simple red diamond. He is still smiling, intentionally leaving an opening. Keep all eight different and on-model.
```

### 团长

以[现行表情表](./chrollo.webp)为输入，输出[动作表](./chrollo-actions.webp)。

```text
The supplied calm black-haired book thief. Very important: keep the identical black four-ended DIAMOND CROSS centered on his forehead, green orb earrings, black hair with purple graphic glints, dark plum coat and white fluffy fur collar in ALL eight cells, same lilac ground as reference. Calm intelligent expressions, subtle closed smile or serious and unreadable. No anger or grimace. His recurring prop is an antique very dark wine-red hardbound book with cream leaves, gold corner pieces and a single large cream-white flat HANDPRINT emblem on the cover. Never letters. Hold the book below his chin.
TOP ROW left to right:
1. Holds the book OPEN to read at chest level, exposing the red handprint cover, but his eyes are looking directly at the player over the top edge, a slight knowing smile.
2. Same angle, eyes down at the open book, a finger turns one crisp CREAM page, a single prominent curling sheet raised mid-turn at the left. Serious.
3. Torso turned, watchful eyes off to one side, holds a compact silver dagger with a dark handle upright in a reverse grip at the viewer's left, calmly preparing a strike. No book.
4. Conjuring: the open book rests low, and ONE small spectral ivory skeletal piranha with angular teeth and tail hovers over it to our left, swimming horizontally. His steady eyes calmly follow the fish with mild interest. No other effect.
BOTTOM ROW:
5. With the open book cradled on one side he projects his other palm toward us, fingers apart with a single small golden fiery star igniting in the center of his palm, unflinching and stern. A borrowed ability.
6. Hands have just CLOSED the book firmly upright against his chest. The white palm print emblem faces us. He tilts his head down, closed eyes and a faint quiet smile.
7. Raises a free hand, fingers poised like a puppeteer with three fine hanging lavender strings coming down from fingertips towards the open book beneath it. Calm half-lidded gaze and tight smile, no puppet visible.
8. A sharp pivot and shoulder leading, horizontally sweeps the CLOSED book's rigid red and gold spine toward the viewer, a strong foreshortened diagonal across the bottom left foreground. Serious direct eye contact. No text, no outlines.
```

### 炸弹魔

以[现行表情表](./genthru.webp)为输入，输出[动作表](./genthru-actions.webp)。

```text
The supplied angular bomber with very high blond hair, blue mirrored angular triangular glasses, pointed nose and chin, royal blue hoodie with white chest stripes and dark violet ground. Keep his distinctive physique and glasses IDENTICAL from frame to frame. His bare hands are large angular and crisp, fingers in convincing perspective. There is a distinct escalation from treacherous politeness to menacing intensity.
TOP ROW:
1. Deceptively friendly smile, one hand held out as if offering a HANDSHAKE, vertical with the thumb raised and fingers extending toward the camera, blue lenses mostly reflective.
2. His body lunges forward with a fierce cold sneer as a bare open palm strikes toward camera at the left in foreshortening. No fire. Fingers straight together upward, heel of hand leading.
3. Secret countdown. One index finger pressed to his lips in a quiet 'shh' gesture, glancing over his lenses, a cunning little smile, other arm low. Never obscure glasses or nose.
4. A sinister smirk under glinting lenses, hand held PALM UP, cupped beside his cheek, a small bright golden ignition spark with three little orange embers sits in his palm.
BOTTOM ROW:
5. Both arms thrust outward with TWO palms facing the viewer, a yellow-orange spark at the center of each palm. A narrow feral slightly open grin, dark sharp brows.
6. An intense controlled single PALM BLAST, leaning forward, projecting one arm straight at the camera to our left. A very distinct graphic, jagged orange and yellow star-shaped explosion with a bright cream center in front of the hand and angular fire shards. Face above and clear. Teeth clenched with effort.
7. Turning aggressively shoulder forward, his bent blue-sleeved ELBOW leads a tight cross-body strike, fist pulled in near his chest. Brows low, clenched mouth. No flames.
8. Pausing to push up the corner of his glasses with a single fingertip, looking sideways with one eye visible through the lens, mouth tense, controlled displeasure. Keep all eight backgrounds deep purple, no text or symbols on glasses.
```

第二次编辑以上一轮的动作表为输入，调整左上角伸手的手型。

```text
Surgical retouch of ONE HAND in the TOP LEFT TILE ONLY of this exact supplied 2:1 game atlas. Preserve the original 4 columns by 2 rows, square placement, character, background, and poses exactly. Do not change the other seven panels. The man's right hand in the TOP LEFT is currently a thumbs-up which has the wrong meaning. Change the gesture to a sly villain offering to shake hands. He is reaching his arm forward toward the viewer in a polite inviting way. Show an OPEN EMPTY hand extended out of his blue sleeve toward us, forearm angled into the foreground at lower left. Four clearly visible long relaxed outstretched fingers angled together diagonally down towards the lower center of this one cell at 5 o'clock, palm foreshortened and facing the viewer, thumb sticking diagonally out to the side at 9 o'clock, NEVER upwards. Fingers should be naturally open, not folded into a fist. No other hand. Make sure all fingertips including thumb are fully visible WITHIN the first square. Preserve his deceptively friendly closed smile, electric blue lenses, playful eyebrows, blond spiked hair and sharp facial geometry. Just match the exact original graphic art of this game. Solid sharp cut-paper flats, no outlines on characters, no gradients, no texture. The second tile should still be a full palm thrust, the 3rd shushing, 4th spark. Preserve every other detail. No text, numbers, lines, gutters, borders or extra graphics.
```

### 磊扎

以[现行表情表](./razor.webp)为输入，输出[动作表](./razor-actions.webp)。

```text
The supplied powerfully built dodgeball referee in a plain white training shirt. Massive square chin, sturdy neck, short spiky purple-black hair. Warm orange-red background with a small star. His smiling eyes are thin curved closed lines even when exerting himself. HE ONLY OPENS THEM IN THE LAST DECISIVE SHOT, cell 7. Bright yellow sports dodgeball with cobalt-blue curved stripes in cells 1 to 3, no text or dark outlines. Make the ball a readable size, never over his face. Convey athletic power and confident ease.
TOP ROW left to right:
1. Supporting a round blue and yellow dodgeball in one large hand at shoulder level on viewer LEFT, facing us with welcoming curved slit eyes, wide relaxed smile.
2. The serve. Shoulder turned dramatically forward, right arm making an open-handed serving follow-through, blue and yellow ball flying out toward us, foreshortened in the bottom left foreground. Thin eyes, determined athletic grin.
3. The heavy spike wind-up. Ball held up on the upper left near his head, his other muscular arm and open hand cocked high behind his head to smash down in a volleyball spike. Slit eyes and broad confident smile. Make the difference from cell 1 obvious.
4. Arms braced together straight out in front of chest with hands joined, elbows locked in a volleyball forearm pass, upper body leaning down, eyes pressed closed, mouth set. No ball.
BOTTOM ROW:
5. As an official he displays the back of ONE upright midnight-blue game card with ornate gold trim and a simple geometric gold ring in its center between two fingers near the side of his face, knowing small smile. No letters or numbers.
6. The referee makes an authoritative call, one arm extends pointing an index finger horizontally to the viewer's left, other arm bent at waist. Commanding mouth slightly open, eyes as firm dark slits. No ball, card, whistle or symbols.
7. Decisive last ball: he lowers his center of gravity, massive shoulders turned into a ready stance, both fists near his chest, his eyes OPEN in very narrow straight horizontal slits with small focused dark pupils. Stern expression, closed horizontal mouth. No ball or card.
8. Congratulating a good rival with a large THUMBS UP hand in the foreground on the left, his familiar curved shut eyes and delighted toothy smile. Keep the entire thumb visible. No ball.
```
