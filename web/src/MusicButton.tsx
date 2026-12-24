import { Icon } from './Icons'

/** 음악이 시작될 때 작게 나왔다가 사라지는 말. 앨범을 가리지 않는 빈 자리에 둔다 (blank: 가로에서 앨범 옆 빈 자리 너비) */
export function MusicNote({ music, blank = 0 }: { music: { note: boolean }; blank?: number }) {
  if (!music.note) return null
  return (
    <p className={`music-note${blank >= 84 ? ' side' : ''}`} style={blank >= 84 ? { width: blank } : undefined}>
      ♪ BGM
    </p>
  )
}

export function MusicButton({ music, className, label }: { music: { has: boolean; on: boolean; toggle: () => void }; className: string; label?: boolean }) {
  if (!music.has) return null
  return (
    <button
      className={className}
      aria-pressed={music.on}
      aria-label={music.on ? '음악 끄기' : '음악 켜기'}
      title={music.on ? '음악 끄기' : '음악 켜기'}
      onClick={(e) => {
        e.stopPropagation()
        music.toggle()
      }}
    >
      <Icon name={music.on ? 'music' : 'mute'} />
      {label && (music.on ? '음악 끄기' : '음악 켜기')}
    </button>
  )
}
