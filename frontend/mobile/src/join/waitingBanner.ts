// The action on Home's "waiting for your family's OK" banner (TC-IND-06). Both open /consent, which tells a class
// student about the school's email (or takes a slip code) and gives a student who joined on their own the family link (FR-05b).
export function waitingActionKey(alone: boolean | undefined): 'home.consentPendingLink' | 'home.consentPendingAction' {
  return alone === true ? 'home.consentPendingLink' : 'home.consentPendingAction';
}
