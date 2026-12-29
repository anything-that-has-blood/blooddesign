import { ExternalLink, GitBranch, GitMerge, RefreshCw } from 'bloodicons/nodes'
import { createSignal, For, Match, Show, Switch } from 'solid-js'
import { type Github, post, type RepoBranch, type RepoLink, remove } from '../api'
import { NAME } from '../brand'
import { me } from '../me'
import { go } from '../route'
import { leaveForRepos } from '../social'
import { Act, Icon, Sheet, Trouble, tell, useWork, type Work } from '../ui'
import { Pick } from './fields'
import type { Studio } from './studio'

/** GitHub is asked by the worker, which may take as long as the server waits for it. */
const PATIENCE_MS = 110_000

const states: Record<RepoLink['state'], string> = {
  '': 'Not proposed yet',
  open: 'Waits for a review',
  closed: 'Closed without a merge',
  merged: 'Merged',
}

const pullOf = (link: { name: string; pull: number }) => `https://github.com/${link.name}/pull/${link.pull}`

/** The place of a design at GitHub: to connect it, to work on a branch of it, and to propose that. */
export function GithubSheet(props: { s: Studio; choose: () => unknown; close: () => void }) {
  const { s } = props
  const now = () => s.github.see()
  const isMine = () => ['admin', 'owner'].includes(s.opened.role)
  return (
    <Sheet title="Design in a repository" wide close={props.close}>
      <Show
        when={now()}
        fallback={
          <p class="hint row" role="status">
            <i class="spin" /> Loading
          </p>
        }
      >
        {(github) => (
          <Switch>
            <Match when={github().link?.main ? github().link : null}>
              {(link) => <Branch s={s} link={link()} choose={props.choose} close={props.close} />}
            </Match>
            <Match when={github().link}>
              {(link) => (
                <Connected
                  s={s}
                  link={link()}
                  branches={github().branches}
                  mine={isMine()}
                  choose={props.choose}
                  close={props.close}
                />
              )}
            </Match>
            <Match when={isMine()}>
              <Connect s={s} github={github()} />
            </Match>
            <Match when={true}>
              <p>
                This design is not in a repository. Somebody who manages this workspace can connect it with one at
                GitHub.
              </p>
            </Match>
          </Switch>
        )}
      </Show>
    </Sheet>
  )
}

function Connect(props: { s: Studio; github: Github }) {
  const { s } = props
  const work = useWork()
  const repos = () => props.github.repos
  const [picked, setPicked] = createSignal('')
  const repo = () => repos().find((r) => String(r.id) === picked()) ?? repos()[0]
  const connect = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const to = repo()
    if (!to) return
    work.run(async () => {
      const { error } = await post<{ error?: string }>(
        `/files/${s.file}/github`,
        { installation: to.installation, repo: to.id, folder: form.get('folder'), branch: form.get('branch') },
        PATIENCE_MS,
      )
      if (error) throw new Error(error)
      s.readGithub()
      tell(`The design is connected with ${to.name}.`)
    }, 'connect')
  }
  return (
    <div class="stack">
      <p>
        The design becomes a folder in your repository at GitHub. Developers and their agents work on it there, you work
        on it here, and changes go to the repository as pull requests.
      </p>
      <ol class="build">
        <li class={repos().length > 0 ? 'done' : ''}>
          <h3>Choose the repositories that {NAME} may use</h3>
          <div class="stack">
            <p class="hint">
              GitHub asks you which ones. {NAME} can read and write files and pull requests there, and nothing else.
            </p>
            <div class="row wrap">
              <a class="btn" href={props.github.install} target="_blank" rel="noopener">
                Choose at GitHub <Icon of={ExternalLink} size={14} />
              </a>
            </div>
          </div>
        </li>
        <li class={repos().length > 0 ? 'done' : ''}>
          <h3>Show which of them are yours</h3>
          <div class="stack">
            <p class="hint">You log in at GitHub for this one question. {NAME} keeps no access to your account.</p>
            <div class="row wrap">
              <Act
                of={work}
                what="leave"
                class={repos().length > 0 ? 'btn' : 'btn main'}
                text={repos().length > 0 ? 'Ask GitHub again' : 'Find my repositories'}
                now="Going to GitHub"
                do={() => leaveForRepos(s.file)}
              />
            </div>
          </div>
        </li>
        <li>
          <h3>Connect the design</h3>
          <Show when={repo()} fallback={<p class="hint">Your repositories show here after the first two steps.</p>}>
            {(to) => (
              <form class="stack" onSubmit={connect}>
                <div class="label">
                  Repository
                  <Pick
                    title="Repository"
                    value={String(to().id)}
                    options={repos().map((r) => ({ id: String(r.id), text: r.name }))}
                    set={setPicked}
                  />
                </div>
                <label class="label">
                  Folder
                  <input class="input mono" name="folder" required value="design" />
                  <span class="hint">
                    A new folder gets this design. A folder that has a design already needs an empty one here.
                  </span>
                </label>
                <label class="label">
                  Branch that the design follows
                  <input class="input mono" name="branch" placeholder={to().branch} />
                </label>
                <div class="row wrap">
                  <Act of={work} what="connect" class="btn main" text="Connect" now="Connecting" />
                </div>
              </form>
            )}
          </Show>
        </li>
      </ol>
      <Trouble of={work} />
    </div>
  )
}

/** Where the design is, whether something goes on there, and what went wrong last. */
function Place(props: { s: Studio; link: RepoLink; work: Work; choose: () => unknown }) {
  const link = () => props.link
  return (
    <>
      <div class="row wrap repo-place">
        <span class="name">
          <strong>
            <a href={link().url} target="_blank" rel="noopener">
              {link().name}
            </a>
          </strong>
          <span class="hint mono">
            {link().folder} · {link().head || link().branch}
          </span>
        </span>
        <Show when={props.s.may && link().state !== 'merged'}>
          <Act
            of={props.work}
            what="look"
            class="btn small push"
            icon={RefreshCw}
            text="Look for changes"
            now="Asking"
            disabled={link().busy}
            do={() => post(`/files/${props.s.file}/github/look`)}
          />
        </Show>
      </div>
      <Show when={link().busy}>
        <p class="hint row" role="status">
          <i class="spin" /> Talking to GitHub
        </p>
      </Show>
      <Show when={!link().busy && link().trouble}>
        <p class="trouble" role="alert">
          {link().trouble}
        </p>
        <Show when={props.s.may && props.s.undecided.see().length > 0}>
          <div class="row wrap">
            <Act of={props.work} what="choose" class="btn main" text="Choose" now="Opening" do={props.choose} />
          </div>
        </Show>
      </Show>
    </>
  )
}

function Connected(props: {
  s: Studio
  link: RepoLink
  branches: RepoBranch[]
  mine: boolean
  choose: () => unknown
  close: () => void
}) {
  const { s } = props
  const work = useWork()
  const begin = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const name = new FormData(e.currentTarget).get('name')
    work.run(async () => {
      const { id } = await post<{ id: string }>(`/files/${s.file}/github/branch`, { name })
      await go(`/d/${id}`)
      props.close()
    }, 'branch')
  }
  const end = async () => {
    await remove(`/files/${s.file}/github`)
    s.readGithub()
    tell('The design is not connected any more. Nothing changed in the repository.')
  }
  return (
    <div class="stack">
      <Place s={s} link={props.link} work={work} choose={props.choose} />
      <p class="hint">
        This design follows the branch {props.link.branch}: what is merged there shows here. To bring a change there,
        make a branch.
      </p>
      <Show when={s.may}>
        <form class="row" onSubmit={begin}>
          <input
            class="input"
            name="name"
            required
            placeholder="What you want to change"
            aria-label="Name of the branch"
          />
          <Act of={work} what="branch" class="btn main" icon={GitBranch} text="New branch" now="Making it" />
        </form>
      </Show>
      <Trouble of={work} />
      <Show when={props.branches.length > 0}>
        <ul class="version-list" aria-label="Branches">
          <For each={props.branches}>
            {(b) => (
              <li class="row">
                <span class="name">
                  <strong>
                    <a href={`/d/${b.file}`}>{b.title}</a>
                  </strong>
                  <span class="hint">
                    <span class="mono">{b.head}</span> · {states[b.state]}
                  </span>
                </span>
                <Show when={b.pull > 0}>
                  <a
                    class="btn small push"
                    href={pullOf({ name: props.link.name, pull: b.pull })}
                    target="_blank"
                    rel="noopener"
                  >
                    #{b.pull} <Icon of={ExternalLink} size={13} />
                  </a>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.mine}>
        <div class="row wrap">
          <Act
            of={work}
            what="end"
            class="btn small"
            text="Disconnect…"
            now="Disconnecting"
            sure="Disconnect this design and its branches from GitHub? The designs and the repository stay as they are."
            do={end}
          />
        </div>
      </Show>
    </div>
  )
}

function Branch(props: { s: Studio; link: RepoLink; choose: () => unknown; close: () => void }) {
  const { s } = props
  const work = useWork()
  const link = () => props.link
  const isProposed = () => link().pull > 0
  const propose = (e: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    work.run(
      () =>
        post(`/files/${s.file}/github/propose`, {
          title: form.get('title'),
          text: form.get('text') ?? '',
          named: form.get('named') === 'on',
        }),
      'propose',
    )
  }
  return (
    <div class="stack">
      <Place s={s} link={link()} work={work} choose={props.choose} />
      <Show when={isProposed()}>
        <p class="row wrap">
          <Icon of={link().state === 'merged' ? GitMerge : GitBranch} size={15} />
          {states[link().state]}
          <a href={pullOf(link())} target="_blank" rel="noopener">
            Pull request #{link().pull}
          </a>
        </p>
      </Show>
      <Show
        when={link().state !== 'merged'}
        fallback={<p class="hint">This branch has ended. Make a new one in the design that follows {link().branch}.</p>}
      >
        <Show when={s.may} fallback={<p class="hint">Only people who may edit this design can propose it.</p>}>
          <form class="stack" onSubmit={propose}>
            <label class="label">
              What changed
              <input class="input" name="title" required maxlength="200" value={s.card.now.name} />
            </label>
            <Show when={!isProposed()}>
              <label class="label">
                Why (optional)
                <textarea class="input" name="text" rows="3" maxlength="10000" />
              </label>
            </Show>
            <label class="row">
              <input type="checkbox" name="named" />
              <span>
                Name me in the commit
                <Show when={me()?.user}>
                  {(user) => (
                    <span class="hint">
                      {' '}
                      as {user().name}, {user().email}. Everybody who can read the repository sees it
                    </span>
                  )}
                </Show>
              </span>
            </label>
            <div class="row wrap">
              <Act
                of={work}
                what="propose"
                class="btn main"
                icon={GitBranch}
                text={isProposed() ? 'Send the new changes' : 'Propose the changes'}
                now="Sending"
                disabled={link().busy}
              />
            </div>
          </form>
        </Show>
      </Show>
      <Trouble of={work} />
      <a href={`/d/${link().main}`} onClick={() => props.close()}>
        Open the design that follows {link().branch}
      </a>
    </div>
  )
}
