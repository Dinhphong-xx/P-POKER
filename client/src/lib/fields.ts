// Standalone replacement for the artifact's Hatch SDK `actionFields` macro
// (`actionFields<typeof Actions>()`). In the artifact, FIELDS.* spread the
// field props the SDK generated for each server action's input field onto
// the matching input/textarea. The standalone client needs no SDK props:
// the only prop the spread contributed to these controlled inputs is the
// field's `name` attribute, so each entry is exactly that. Field paths and
// usage sites are unchanged from the artifact's App.tsx.
export const FIELDS = {
  createSession: {
    name: { name: "name" },
    base_bet: { name: "base_bet" },
  },
  recordHand: {
    bet: { name: "bet" },
  },
  updateHand: {
    bet: { name: "bet" },
  },
  adjustBalance: {
    amount: { name: "amount" },
    note: { name: "note" },
  },
  addPlayer: {
    name: { name: "name" },
  },
} as const;
