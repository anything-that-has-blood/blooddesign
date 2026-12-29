import { Copy } from 'bloodicons/nodes'
import { createSignal, For, Show } from 'solid-js'
import { ago, type Card, get, post, type Version } from '../api'
import { Act, copyText, Icon, Sheet, Trouble, tell, tellWhy, useWork } from '../ui'
import { Pick } from './fields'
import { keys } from './menus'
import type { Studio } from './studio'

export function ShareSheet(props: { s: Studio; close: () => void }) {
  const { s } = props
  const [link, setLink] = createSignal(s.opened.card.share)
  const pages = () => s.about.see().pages
  const [page, setPage] = createSignal('')
  const address = () => `${location.origin}/s/${link()}${page() && `?page=${page()}`}`
  const work = useWork()
  const turn = (box: HTMLInputElement) => {
    const on = box.checked
    work.run(
      async () => {
        const made = await post<{ link: string }>(`/files/${s.file}/share`, { on }).catch((error) => {
          box.checked = !on
          throw error
        })
        setLink(made.link)
        s.opened.card.share = made.link
      },
      on ? 'Making the link' : 'Ending the link',
    )
  }
  return (
    <Sheet title="Share this design" close={props.close}>
      <div class="stack">
        <p>
          People in your workspace can open this design already.{' '}
          <a href={`/w/${s.opened.card.workspace}/team`}>Invite more</a>
        </p>
        <label class="row">
          <input
            type="checkbox"
            checked={link() !== ''}
            disabled={!s.may || work.busy() !== ''}
            onChange={(e) => turn(e.currentTarget)}
          />
          Everyone with the link can look at it and play it
        </label>
        <Show when={work.busy()}>
          <span class="hint row" role="status">
            <i class="spin" /> {work.busy()}
          </span>
        </Show>
        <Trouble of={work} />
        <Show when={link()}>
          <Show when={pages().length > 1}>
            <div class="label">
              The link opens
              <Pick
                title="The page that the link opens"
                value={page()}
                options={pages().map((p, i) => ({ id: i === 0 ? '' : p.id, text: p.name }))}
                set={setPage}
              />
              <span class="hint">They can go to the other pages from there.</span>
            </div>
          </Show>
          <div class="row">
            <input
              class="input mono"
              readonly
              aria-label="The link"
              value={address()}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" class="btn main" onClick={() => copyText(address())}>
              <Icon of={Copy} /> Copy
            </button>
          </div>
          <p class="hint">
            They see new changes when they load the page again. They cannot see comments or the talk with the agent.
          </p>
        </Show>
      </div>
    </Sheet>
  )
}

export function Versions(props: {
  s: Studio
  close: () => void
  open: (file: string) => unknown
  compare: (version: string) => unknown
}) {
  const { s } = props
  const base = `/files/${s.file}/versions`
  const [list, setList] = createSignal<Version[]>()
  const load = () => get<Version[]>(base).then(setList, tellWhy)
  load()
  s.readTurns()
  const work = useWork()
  const keep = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const box = e.currentTarget
    work.run(async () => {
      await post(base, { name: new FormData(box).get('name') })
      box.reset()
      await load()
    }, 'keep')
  }
  const back = (v: Version) =>
    post(`${base}/${v.id}`).then(() => {
      tell(`The design is as it was in “${v.name}”. What it was before is a version too.`)
      props.close()
    })
  const copy = () =>
    post<Card>(`/workspaces/${s.opened.card.workspace}/files`, {
      name: `${s.opened.card.name} copy`,
      from: s.file,
    }).then((c) => props.open(c.id))
  return (
    <Sheet title="Versions" close={props.close}>
      <div class="stack">
        <Show when={s.may}>
          <form class="row" onSubmit={keep}>
            <input class="input" name="name" required placeholder="Version name" aria-label="Version name" />
            <Act of={work} what="keep" class="btn main" text="Save version" now="Saving" />
          </form>
        </Show>
        <p class="hint">
          Every change is saved at once. While you or an agent work, a version is kept each 15 minutes, and before each
          run of the agent. Give one a name when you want to find it again.
        </p>
        <Trouble of={work} />
        <Show when={!list()}>
          <p class="hint row" role="status">
            <i class="spin" /> Loading the versions
          </p>
        </Show>
        <Show when={list()?.length === 0}>
          <p class="hint">There are no versions yet.</p>
        </Show>
        <ul class="version-list">
          <For each={list()}>
            {(v) => (
              <li class="row">
                <span class="name">
                  <strong>{v.name}</strong>
                  <span class="hint">
                    {v.author} · {ago(v.at)}
                  </span>
                </span>
                <Act
                  of={work}
                  what={`compare ${v.id}`}
                  class="btn small push"
                  text="Compare with now"
                  now="Opening"
                  do={() => props.compare(v.id)}
                />
                <Show when={s.may}>
                  <Act
                    of={work}
                    what={v.id}
                    class="btn small"
                    text="Restore…"
                    now="Restoring"
                    sure={`Restore “${v.name}”? Your current design will be saved as a version.`}
                    do={() => back(v)}
                  />
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={s.may && s.turns.see().length > 0}>
          <h3>Changes by agents</h3>
          <p class="hint">Undo what an agent did in one go. What people changed since then stays.</p>
          <ul class="version-list">
            <For each={s.turns.see()}>
              {(t) => (
                <li class="row">
                  <span class="name">
                    <strong>{t.run ? 'Agent in the chat' : t.name}</strong>
                    <span class="hint">
                      {t.steps} {t.steps === 1 ? 'change' : 'changes'} · {ago(t.ended)}
                    </span>
                  </span>
                  <Act
                    of={work}
                    what={`turn ${t.id}`}
                    class="btn small push"
                    text="Undo"
                    now="Undoing"
                    do={() => s.takeBack(t).then(props.close)}
                  />
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Act of={work} what="copy" class="btn small" text="Duplicate design" now="Duplicating" do={copy} />
      </div>
    </Sheet>
  )
}

export function Help(props: { close: () => void }) {
  const all: [string, string][] = [
    ['V  H  F  R  O  T', 'Move, view, frame, box, oval, text'],
    ['C, then click', 'Comment on what is there. Nothing changes until Esc'],
    ['L  Shift L  P', 'Line, arrow, pen. With Shift they keep to steps of 45 degrees'],
    ['Click, or drag', 'With the pen: a corner, or a curve with handles'],
    ['Enter  Backspace', 'With the pen: end the path, take back the last point'],
    ['Space and drag', 'Move the view'],
    ['Ctrl and wheel', 'Zoom. Two fingers do it, too'],
    ['Shift 1  Shift 2', 'Show everything, show what is picked'],
    ['Ctrl click', 'Pick the innermost thing'],
    ['Double click', 'Go one deeper, write in a text, crop an image, or change the points of a path'],
    ['Enter  Shift Enter', 'Go in, go out'],
    ['Ctrl B  I  U  K', 'In a text: bold, italic, underlined, link'],
    ['Alt ←  Alt →', 'Pick the previous or the next layer'],
    ['Alt and drag', 'Take a copy'],
    ['Alt and point', 'Measure the distance'],
    ['Shift A', 'Lay out in a row or a column'],
    ['Ctrl G  Ctrl Shift G', 'Put in a frame, take out of it'],
    ['Ctrl Alt K', 'Make a component'],
    ['Ctrl Alt U  S  I  X', 'Combine shapes: union, subtract, intersect, exclude'],
    ['Ctrl D', 'Duplicate'],
    ['Ctrl Alt C  Ctrl Alt V', 'Copy the style, paste it'],
    ['[  ]', 'To the back, to the front'],
    ['1 to 9', 'Opacity'],
    ['Ctrl Enter', 'Play'],
    ['Ctrl \\', 'Panels'],
  ]
  return (
    <Sheet title="Keys" close={props.close}>
      <dl class="keys">
        <For each={all}>
          {([key, text]) => (
            <>
              <dt class="mono">{keys(key)}</dt>
              <dd>{text}</dd>
            </>
          )}
        </For>
      </dl>
    </Sheet>
  )
}
