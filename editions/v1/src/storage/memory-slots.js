/* First-edition memory card blocks. The Book! edition uses its own database
 * ("greed-island-memory-card-v2"); the two editions never share blocks. */
import { createMemorySlots } from "../../../../shared/storage/memory-slots.js";
import { parseSaveArchive } from "./save-archive.js";

export { AUTO_SLOT_ID, MANUAL_SLOT_IDS, SLOT_IDS } from "../../../../shared/storage/memory-slots.js";

const slots = createMemorySlots({ dbName: "greed-island-memory-card", parseSaveArchive });

export const {
  listSlots,
  writeSlot,
  writeAutoSlot,
  autoSlotDue,
  readSlotArchive,
  deleteSlot,
  markSlotExported,
  slotsOlderThan,
  deleteSlots,
  firstEmptyManualSlot,
  __resetSlotsForTests,
} = slots;
