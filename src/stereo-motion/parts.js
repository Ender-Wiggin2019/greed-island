// Moving elements from the original vector plates, in their native view boxes.
import binding from "./parts/012-binding.svg?raw";
import leftLeaf from "./parts/012-leftLeaf.svg?raw";
import rightLeaf from "./parts/012-rightLeaf.svg?raw";
import letters from "./parts/012-letters.svg?raw";
import ribbon from "./parts/012-ribbon.svg?raw";
import slip from "./parts/012-slip.svg?raw";
import dial from "./parts/036-dial.svg?raw";
import rings from "./parts/036-rings.svg?raw";
import gear from "./parts/036-gear.svg?raw";
import pearl from "./parts/036-pearl.svg?raw";
import triangle from "./parts/1036-triangle.svg?raw";
import cliffs from "./parts/008-cliffs.svg?raw";
import kelpA from "./parts/008-kelpA.svg?raw";
import kelpB from "./parts/008-kelpB.svg?raw";
import bubble from "./parts/008-bubble.svg?raw";

import chip from "./parts/033-chip.svg?raw";
import machine from "./parts/1011-machine.svg?raw";
import apple from "./parts/1011-apple.svg?raw";
import sash from "./parts/102-sash.svg?raw";
import bands from "./parts/110-bands.svg?raw";
import stream from "./parts/110-stream.svg?raw";
import feather from "./parts/110-feather.svg?raw";

export const parts = {
  "033": { chip },
  "065": { bubble },
  1011: { apple, machine, bubble },
  102: { sash },
  110: { bands, stream, feather },
  "012": { binding, leftLeaf, rightLeaf, letters, ribbon, slip },
  "036": { dial, rings, gear, pearl },
  1036: { triangle },
  "002": { bubble },
  "008": { cliffs, kelpA, kelpB, bubble },
};
