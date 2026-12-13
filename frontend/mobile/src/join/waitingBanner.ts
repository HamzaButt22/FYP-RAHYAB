// The action on Home's "waiting for your family's OK" banner (TC-IND-06). Both open /consent, which shows the
// slip-code form to a class student and the family-link sheet to a student who joined on their own (FR-05b).
export function waitingActionKey(alone: boolean | undefined): 'home.consentPendingLink' | 'home.consentPendingAction' {
  return alone === true ? 'home.consentPendingLink' : 'home.consentPendingAction';
}
