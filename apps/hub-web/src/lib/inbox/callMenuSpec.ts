/**
 * @task عقد قائمة الاتصال الرباعية النهائية ومزوّدي الاجتماعات السبعة الإلزاميين (الحزمة 12)
 */
export interface CallMenuAction {
  id: 'voice_instant' | 'video_instant' | 'schedule_whatsapp' | 'schedule_meeting';
  label: string;
}

export const CALL_MENU_ACTIONS: readonly CallMenuAction[] = [
  { id: 'voice_instant', label: 'اتصال صوتي' },
  { id: 'video_instant', label: 'اتصال فيديو' },
  { id: 'schedule_whatsapp', label: 'جدولة مكالمة واتساب' },
  { id: 'schedule_meeting', label: 'جدولة اجتماع خارجي' },
] as const;

export const MEETING_PROVIDERS_LIST = [
  { key: 'google_meet', label: 'Google Meet' },
  { key: 'microsoft_teams', label: 'Microsoft Teams' },
  { key: 'zoom', label: 'Zoom' },
  { key: 'livekit', label: 'LiveKit' },
  { key: 'jitsi', label: 'Jitsi' },
  { key: 'webex', label: 'Webex' },
  { key: 'goto', label: 'GoTo' },
] as const;

export const STICKER_EXPORT_SIZE = 512;
export const STICKER_DISPLAY_SIZE = 140;
export const JUMBO_EMOJI_MAX_COUNT = 3;
export const JUMBO_EMOJI_PX = 36;
