import type { Request } from '@fledgent/contracts'
import type { Key, Translator } from '@fledgent/i18n'
import { names } from '../lib/clients'

type DoneKey = Extract<Key, `app.done${string}`>

function doneKey(r: Request, sample: boolean): DoneKey {
  switch (r.op) {
    case 'documentDraft':
      return r.accept ? 'app.done_accept' : 'app.done_discard'
    case 'review':
      return r.action === 'dismiss' ? 'app.done_dismiss' : 'app.done_review'
    case 'resolve':
      return r.accept ? 'app.done_accept' : 'app.done_discard'
    case 'saveMcp':
      return r.enable ? 'app.done_addMcp' : 'app.done_saveMcp'
    case 'grow':
      return r.sessions || r.documents ? 'app.done_growOn' : 'app.done_growOff'
    case 'freehand':
      return r.enabled ? 'app.done_freehandOn' : 'app.done_freehandOff'
    case 'messages':
      return r.enabled ? 'app.done_messagesOn' : 'app.done_messagesOff'
    case 'messageLimit':
      return r.most ? 'app.done_messageLimit' : 'app.done_messageNoLimit'
    case 'onDemand':
      return r.enabled ? 'app.done_onDemandOn' : 'app.done_onDemandOff'
    case 'serverUse':
      return r.used ? 'app.done_serverUsed' : 'app.done_serverUnused'
    case 'skillUse':
      return r.used ? 'app.done_skillsUsed' : 'app.done_skillsUnused'
    case 'autoProfiles':
      return r.enabled ? 'app.done_autoProfilesOn' : 'app.done_autoProfilesOff'
    case 'drive':
      return sample ? 'app.done_driveSample' : 'app.done_drive'
    case 'launch':
      return sample ? 'app.done_launchSample' : 'app.done_launch'
    case 'memorySave':
      return r.item ? 'app.done_memoryChange' : 'app.done_memorySave'
    case 'memorySwitch':
      return r.on ? 'app.done_memorySwitchOn' : 'app.done_memorySwitchOff'
    case 'memoryLeave':
      return r.back ? 'app.done_memoryLeaveBack' : 'app.done_memoryLeave'
    case 'memoryAuto':
      return r.on ? 'app.done_memoryAutoOn' : 'app.done_memoryAutoOff'
    case 'syncShare':
      return r.on ? 'app.done_syncShareOn' : 'app.done_syncShareOff'
    case 'syncAuto':
      return r.rule ? 'app.done_syncAutoOn' : 'app.done_syncAutoOff'
    case 'syncLeave':
      return r.back ? 'app.done_syncLeaveBack' : 'app.done_syncLeave'
    case 'setUp':
    case 'syncSolve':
    case 'syncUndo':
    case 'memoryApply':
    case 'memoryRemove':
    case 'memoryRestore':
    case 'scan':
    case 'unlockVault':
    case 'lockVault':
    case 'changePasscode':
    case 'forgetMcpKey':
    case 'deleteMcp':
    case 'price':
    case 'costScan':
    case 'route':
    case 'install':
    case 'distill':
    case 'readDocuments':
    case 'testDrafts':
    case 'stopTests':
    case 'documents':
    case 'checkSkills':
    case 'testSkills':
    case 'installSkill':
    case 'removeSkills':
    case 'restoreSkill':
    case 'useApp':
    case 'dropApp':
    case 'rollback':
    case 'instructions':
    case 'setIcon':
    case 'runDefaults':
    case 'restoreProfile':
    case 'relocateProject':
    case 'removeAgent':
      return `app.done_${r.op}`
    default:
      return 'app.done'
  }
}

/** The confirmation shown after a request succeeds. */
export function doneMessage(r: Request, sample: boolean) {
  // Only this is kept with the message. The request can hold a passcode.
  const key = doneKey(r, sample),
    client = 'client' in r && r.client ? names[r.client] : ''
  return (t: Translator) => {
    const text = t(key, { client })
    return sample ? t('app.simulated', { text }) : text
  }
}
