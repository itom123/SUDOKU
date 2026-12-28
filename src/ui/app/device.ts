/** What kind of browser this is, as far as the game has to know (docs/PHONE.md). It is asked here and told to nobody. */
const here = typeof navigator === 'undefined' ? { userAgent: '', platform: '', maxTouchPoints: 0 } : navigator

export interface Kind {
  /** An iPhone or an iPad, whatever the browser is called: all of them are WebKit there. */
  apple: boolean
  /** A window inside another app, such as WeChat or KakaoTalk. It has bars of its own and gives the game no icon. */
  within: boolean
  /** The version of Safari itself on an iPhone, which says where its sign for sharing stands; 0 in any other browser, and on an iPad, where that sign is in the bar. */
  safari: number
}
/** Windows inside apps that call themselves Safari on an iPhone, or carry no mark on Android: WeChat, KakaoTalk, NAVER, Daum, Google, TikTok, Bing, Baidu, Snapchat, WhatsApp. */
const APPS = /MicroMessenger|KAKAOTALK|NAVER\(inapp|DaumApps|GSA\/|BytedanceWebview|BingSapphire|BaiduHD|Snapchat|WAiOS|WA4A/i
/**
 * An iPad calls itself a Mac, but no Mac has fingers. Most windows inside an app leave out the name of Safari, which all browsers of an iPhone
 * have; on Android they are marked `wv`. Safari itself has nothing more to say than its version and its name.
 */
export function kindOf({ userAgent: agent, platform, maxTouchPoints }: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>): Kind {
  const apple = /iP(?:hone|ad|od)/.test(agent) || (platform === 'MacIntel' && maxTouchPoints > 1)
  const within = APPS.test(agent) || (apple ? !/ Safari\//.test(agent) : /; wv\)/.test(agent))
  return { apple, within, safari: Number(/iP(?:hone|od).* Version\/(\d+)[\d.,]* Mobile\/\w+ Safari\/[\d.]+$/.exec(agent)?.[1] ?? 0) }
}
export const KIND = kindOf(here), APPLE = KIND.apple

const shows = (mode: string): boolean => typeof matchMedia !== 'undefined' && matchMedia(`(display-mode: ${mode})`).matches
/** The game was opened from an icon of its own. On an iPhone the media query says `fullscreen` then (WebKit 264218), so its own word counts too. */
export const INSTALLED = (here as { standalone?: boolean }).standalone === true || shows('standalone')
/** There are no bars that could go: the game has an icon, or the browser fills the screen by itself. */
export const isBare = (): boolean => INSTALLED || (!document.fullscreenElement && shows('fullscreen'))
