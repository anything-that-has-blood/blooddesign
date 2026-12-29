import { Portal } from '@solidjs/web'
import { X } from 'bloodicons/nodes'
import { createEffect, createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { type Asked, type Conflict, get, post, why } from '../api'
import { Wait } from '../opening'
import { Act, Icon, Trouble, useWork } from '../ui'
import { Differ, wordsOf } from './differ'
import { InTheDark, type Picture, Sides, Value, walkList } from './Sides'
import type { Studio } from './studio'
import './changes.css'

type Form = 'base' | 'design' | 'folder'
const NAMES: Record<Form, string> = { base: 'Before', design: 'Ours, this design', folder: 'Theirs, the folder' }
const SIDES = { design: 'Ours', folder: 'Theirs', '': 'Open' } as const
/** How long the design rests before its picture is drawn again. */
const REST_MS = 400

/** What a folder and the design both changed, with a picture of each side. When all of it is decided, `blooddesign sync`
 * goes on. */
export function Choose(props: { s: Studio; close: () => void }) {
  const { s } = props
  let box: HTMLDialogElement | undefined
  let list: HTMLElement | undefined
  const narrow = matchMedia('(width < 760px)').matches
  const [differ, setDiffer] = createSignal<Differ>()
  /** Counts how often the forms changed, and says whether there are pictures. */
  const [drawn, setDrawn] = createSignal({ turn: 0, has: false })
  const [lost, setLost] = createSignal('')
  const [dark, setDark] = createSignal(s.dark.now)
  const id = s.undecided.now.find((a) => a.conflicts.some((c) => c.side === ''))?.id
  const [picked, setPicked] = createSignal('')
  const work = useWork()

  const asked = createMemo(() => s.undecided.see().find((a) => a.id === id))
  const all = () => asked()?.conflicts ?? []
  const left = () => all().filter((c) => c.side === '').length
  const one = createMemo(() => all().find((c) => c.id === picked()) ?? all().find((c) => c.side === '') ?? all()[0])

  let turn = 0
  const load = async (question: Asked) => {
    const mine = ++turn
    setLost('')
    try {
      const desk = differ() ?? (await Differ.open())
      const { base, folder } = await get<{ base: string; folder: string }>(`/files/${s.file}/asked/${question.id}`)
      if (mine !== turn) return
      const has = base !== '' && folder !== ''
      if (has) {
        desk.keep('base', base)
        desk.keep('folder', folder)
        desk.keep('design', s.engine('save', null))
      }
      setDiffer(desk)
      setDrawn({ turn: mine, has })
    } catch (error) {
      if (mine === turn) setLost(why(error))
    }
  }
  const again = () => {
    const now = asked()
    return now && load(now)
  }
  // A folder that changed in between asks again under the same name.
  createEffect(
    () => `${asked()?.id} ${asked()?.at}`,
    () => {
      again()
    },
  )
  let waits = 0
  createEffect(
    () => s.beat.see(),
    () => {
      clearTimeout(waits)
      waits = window.setTimeout(() => {
        const desk = differ()
        if (!desk || !drawn().has) return
        desk.keep('design', s.engine('save', null))
        setDrawn({ turn: ++turn, has: true })
      }, REST_MS)
      return () => clearTimeout(waits)
    },
  )
  onSettled(() => {
    box?.showModal()
  })

  const spots = createMemo(() => {
    const desk = differ()
    const conflict = one()
    if (!desk || !conflict || !drawn().has || conflict.what !== 'layer') return undefined
    const where = (form: Form) => desk.spot(form, conflict.node)
    return { base: where('base'), design: where('design'), folder: where('folder') }
  })
  const pictures = createMemo((): Picture[] => {
    const desk = differ()
    const conflict = one()
    const where = spots()
    const forms: Form[] = narrow ? ['design', 'folder'] : ['base', 'design', 'folder']
    const top = where && (where.design.top || where.folder.top || where.base.top)
    return forms.map((form) => {
      const its = where?.[form].top || top || ''
      const html = desk && its ? desk.look(form, its, dark()) : ''
      return {
        id: form,
        name: NAMES[form],
        html,
        none: where ? 'It is not there.' : '',
        marks: conflict ? [{ id: conflict.node, how: 'different', pick: conflict.id }] : [],
      }
    })
  })

  const titleOf = (node: string) => {
    const desk = differ()
    return (desk && drawn().has && (desk.spot('design', node).title || desk.spot('folder', node).title)) || node
  }
  const named = (c: Conflict) => c.title || (c.what === 'design' ? 'The design' : c.node)
  const about = (c: Conflict) => (c.key === 'all' ? 'Everything in it' : wordsOf(c.key, titleOf))
  const has = (c: Conflict, form: Form) => {
    if (c.key === 'all') return <span>{form === 'base' ? '' : 'All of it as it is on this side'}</span>
    if (c.key !== 'gone') return <Value of={c.key} is={c[form]} />
    return <span>{form === 'base' ? 'It was there' : c[form] === '' ? 'Took it away' : 'Changed it'}</span>
  }

  const decide = async (c: Conflict, side: 'design' | 'folder') => {
    const question = asked()
    if (!question) return
    const now = await post<Asked>(`/files/${s.file}/asked/${question.id}`, { conflict: c.id, side }).catch((error) => {
      s.readAsked()
      throw error
    })
    s.undecided.set(s.undecided.now.map((a) => (a.id === now.id ? now : a)))
    const at = now.conflicts.findIndex((o) => o.id === c.id)
    const next = [...now.conflicts.slice(at), ...now.conflicts.slice(0, at)].find((o) => o.side === '')
    setPicked(next?.id ?? c.id)
    requestAnimationFrame(() => list?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <Portal>
      <dialog
        ref={box}
        class="changes"
        aria-label="Changed on both sides"
        onClose={() => props.close()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <header class="changes-bar">
          <h2>Changed on both sides</h2>
          <p class="ends hint">
            <Show when={asked()}>
              {(a) => (
                <span class="folder-name">
                  {a().name}
                  {a().branch && ` on ${a().branch}`}
                </span>
              )}
            </Show>
          </p>
          <InTheDark on={dark()} set={setDark} />
          <button type="button" class="btn plain icon" aria-label="Close" title="Close" onClick={() => box?.close()}>
            <Icon of={X} />
          </button>
        </header>
        <Show
          when={asked()}
          fallback={
            <div class="changes-none" role="status">
              <p>
                <strong>Nothing is left to decide</strong>
              </p>
              <p class="hint">The folder goes on, or it does not differ any more.</p>
              <div>
                <button type="button" class="btn" onClick={() => box?.close()}>
                  Back to the design
                </button>
              </div>
            </div>
          }
        >
          <Show
            when={differ() && !lost()}
            fallback={
              <div class="changes-wait">
                <Wait what="Loading both sides" lost={lost()} again={again} />
              </div>
            }
          >
            <p class="changes-said" role="status">
              {left() > 0
                ? `${left()} of ${all().length} to decide.`
                : 'All of it is decided. The folder goes on by itself with “sync --watch”, or when somebody runs “blooddesign sync” there.'}
            </p>
            <div class="changes-body choosing">
              <nav class="changes-list" aria-label="What both sides changed" ref={list} onKeyDown={walkList}>
                <ul>
                  <For each={all()} keyed={(c) => c.id}>
                    {(c) => (
                      <li>
                        <button
                          type="button"
                          class="change"
                          data-conflict={c().id}
                          aria-current={one()?.id === c().id ? 'true' : undefined}
                          onClick={() => setPicked(c().id)}
                        >
                          <span class="titled">
                            <span>{named(c())}</span>
                            <span class="hint">{about(c())}</span>
                          </span>
                          <span class={['how', { open: c().side === '' }]}>{SIDES[c().side]}</span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              </nav>
              <Show when={one()}>
                {(c) => (
                  <section class="choosing-stage" aria-label={named(c())}>
                    <div class="choosing-head">
                      <h3>{named(c())}</h3>
                      <p class="hint">
                        {about(c())}
                        {spots()?.design.screen &&
                          spots()?.design.screen !== named(c()) &&
                          `, in ${spots()?.design.screen}`}
                      </p>
                      <Show when={narrow && c().key !== 'all'}>
                        <p class="row">
                          <span class="side-name">Before</span> {has(c(), 'base')}
                        </p>
                      </Show>
                      <Show when={!drawn().has}>
                        <p class="hint">Both designs together are too large to show pictures here.</p>
                      </Show>
                      <Trouble of={work} />
                    </div>
                    <div class="changes-stage">
                      <Sides pictures={pictures()} over={false} picked={c().id} pick={() => undefined}>
                        {(form) => (
                          <div class={['choice', { chosen: c().side === form }]}>
                            {has(c(), form === 'design' || form === 'folder' ? form : 'base')}
                            <Show when={form === 'design'}>
                              <Act
                                of={work}
                                what="ours"
                                class={c().side === 'design' ? 'btn on' : 'btn'}
                                text="Keep ours"
                                now="Keeping"
                                do={() => decide(c(), 'design')}
                              />
                            </Show>
                            <Show when={form === 'folder'}>
                              <Act
                                of={work}
                                what="theirs"
                                class={c().side === 'folder' ? 'btn on' : 'btn'}
                                text="Take theirs"
                                now="Taking"
                                do={() => decide(c(), 'folder')}
                              />
                            </Show>
                          </div>
                        )}
                      </Sides>
                    </div>
                  </section>
                )}
              </Show>
            </div>
          </Show>
        </Show>
      </dialog>
    </Portal>
  )
}
