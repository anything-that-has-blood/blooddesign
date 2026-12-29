import type { IconNode } from 'bloodicons/nodes'
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  ArrowDown,
  ArrowRight,
  Baseline,
  Blend,
  Component,
  CornerUpLeft,
  Crop,
  Eye,
  EyeOff,
  Italic,
  LayoutGrid,
  Link,
  Minus,
  Plus,
  RotateCw,
  Scan,
  Square,
  SquareRoundCorner,
  Strikethrough,
  Underline,
  Unlink,
  Upload,
  WrapText,
  Zap,
} from 'bloodicons/nodes'
import type { Element as Piece } from 'solid-js'
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js'
import { keepPicture } from '../api'
import { accent } from '../brand'
import { copyText, Icon, menuUnder, Sheet, tellWhy } from '../ui'
import { CodePart, holderOf } from './CodeLink'
import { Color } from './color'
import * as todo from './commands'
import { crop, imageOf } from './crop'
import { type Op, round, type Seen, type Style, type Way } from './engine'
import { FontList, quoted } from './FontList'
import { Choices, Num, type Option, Part, Pick, Text } from './fields'
import { CellRow, GridRows } from './Grid'
import { saveGodot } from './godot'
import { Mark, Marked, strays } from './House'
import { drawingsOf, LinesPart } from './Lines'
import { BlendMode, Blur, Fills, Limits, MoreFilters, Shadows } from './Looks'
import type { Key } from './letters'
import { keys } from './menus'
import { fromMiddle, holdsOf, offMiddle } from './pins'
import { SizeNote, SizesPart } from './Sizes'
import { sizeOps } from './shapes'
import type { Studio } from './studio'
import { closest, familyOf, properties, readVariant } from './variants'
import { MIXED } from './words'

type Marks = (key: string) => Piece
const option = (id: string, text = id): Option => ({ id, text })
const weights = ['100', '200', '300', '400', '500', '600', '700', '800', '900'].map((w, i) =>
  option(w, ['Thin', 'Extra light', 'Light', 'Regular', 'Medium', 'Semibold', 'Bold', 'Extra bold', 'Black'][i]),
)
const effects = ['opacity', 'filter', 'backdrop-filter', 'mix-blend-mode', 'box-shadow']
const spots = ['flex-start', 'center', 'flex-end']

export function Inspector(props: { s: Studio }) {
  const s = props.s
  const picked = s.picked.see
  const seen = createMemo<Seen[]>(() => {
    s.beat.see()
    return picked()
      .slice(0, 60)
      .map((id) => s.engine('seen', { id }))
      .filter((n) => n !== null)
  })
  return (
    <Show when={seen()[0]} fallback={<PageSide s={s} />}>
      {(first) => <Sides s={s} all={seen()} first={first()} />}
    </Show>
  )
}

/** What there is to say when nothing is picked. */
function PageSide(props: { s: Studio }) {
  const { s } = props
  return (
    <>
      <Part title="Canvas">
        <div class="pair">
          <span class="hint">Show it as</span>
          <Pick
            title="Light or dark"
            value={s.dark.see() ? 'dark' : 'light'}
            options={[option('light', 'Light'), option('dark', 'Dark')]}
            set={(to) => s.setDark(to === 'dark')}
          />
        </div>
      </Part>
      <Part title="Start with a frame">
        <div class="sizes">
          <For
            each={[
              { name: 'Desktop', w: 1440, h: 900 },
              { name: 'Laptop', w: 1280, h: 800 },
              { name: 'Tablet', w: 834, h: 1194 },
              { name: 'Phone', w: 393, h: 852 },
              { name: 'Slide', w: 1920, h: 1080 },
              { name: 'Card', w: 400, h: 300 },
              { name: 'Square post', w: 1080, h: 1080 },
              { name: 'A4 page', w: 794, h: 1123 },
            ]}
          >
            {(size) => (
              <button type="button" disabled={!s.may} onClick={() => newBoard(s, size)}>
                {size.name}
                <span class="hint">
                  {size.w} × {size.h}
                </span>
              </button>
            )}
          </For>
        </div>
      </Part>
      <Part title="For a game">
        <div class="sizes">
          <For
            each={[
              { name: 'Full HD', w: 1920, h: 1080 },
              { name: 'QHD', w: 2560, h: 1440 },
              { name: 'Ultrawide', w: 3440, h: 1440 },
              { name: 'Steam Deck', w: 1280, h: 800 },
            ]}
          >
            {(size) => (
              <button type="button" disabled={!s.may} onClick={() => newBoard(s, { ...size, clear: true })}>
                {size.name}
                <span class="hint">
                  {size.w} × {size.h}
                </span>
              </button>
            )}
          </For>
        </div>
        <p class="hint">
          These have no background, because the game is behind them. Export gives a scene for Godot with real nodes.
        </p>
      </Part>
      <Part title="Or with a mock that works">
        <button type="button" class="btn" disabled={!s.may} onClick={() => todo.startLive(s)}>
          <Icon of={Zap} size={15} /> Live frame
        </button>
        <p class="hint">It runs HTML, CSS and JavaScript of its own. The agent can write it for you.</p>
      </Part>
    </>
  )
}

const newBoard = (s: Studio, size: { name: string; w: number; h: number; clear?: boolean }) => {
  const all = s.canvas.boxesSeen()
  const x = Math.round(Math.max(-120, ...all.map((b) => b.x + b.w)) + 120)
  const y = Math.round(Math.min(0, ...all.map((b) => b.y)))
  const id = todo.add(s, {
    kind: 'frame',
    parent: todo.pageOf(s),
    name: size.name,
    style: {
      position: 'absolute',
      left: `${x}px`,
      top: `${y}px`,
      width: `${size.w}px`,
      height: `${size.h}px`,
      ...(size.clear ? {} : { 'background-color': '#ffffff' }),
      overflow: 'hidden',
    },
  })
  s.drawNow()
  s.pick([id])
  todo.showPicked(s, 1)
}

function Sides(props: { s: Studio; all: Seen[]; first: Seen }) {
  const { s } = props
  const node = () => props.first.node
  const kind = () => node().kind
  /** An image, or the frame that cuts one off. */
  const canCrop = () => props.all.length === 1 && s.may && imageOf(s, s.picked.see()[0] ?? '') !== ''
  const changer = () => (
    <label class="btn small">
      Change the picture
      <input
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => {
          const ids = kind() === 'image' ? s.picked.now : [imageOf(s, s.picked.now[0] ?? '')]
          const file = e.currentTarget.files?.[0]
          if (file) keepPicture(s.opened.card.workspace, file).then((src) => s.set('src', src, '', ids), tellWhy)
        }}
      />
    </label>
  )
  const cropper = () => (
    <button
      type="button"
      class="btn small"
      title="Choose which part shows (double click)"
      onClick={() => crop(s, s.picked.now[0] ?? '')}
    >
      <Icon of={Crop} size={14} /> Crop
    </button>
  )
  const css = (key: string) => props.first.look[key] ?? ''
  const mixed = (key: string) => props.all.some((n) => (n.look[key] ?? '') !== css(key))
  const val = (key: string) => s.trial.see()[key] ?? (mixed(key) ? 'Mixed' : css(key))
  const set =
    (key: string) =>
    (to: string, group = '') =>
      s.set(`style.${key}`, to === 'Mixed' ? css(key) : to, group)
  /** While a part of a text is selected, these belong to its words. Otherwise to the whole text. */
  const part = () => {
    const chosen = s.words.see()?.chosen.see()
    return chosen?.part ? chosen : undefined
  }
  const setWords = (key: Key, name: string) => (to: string, group?: string) =>
    s.words.now?.chosen.now?.part ? s.words.now.set(key, to, group) : set(name)(to, group)
  const linesNow = () => {
    const look = part()?.look
    if (!look) return css('text-decoration')
    return look.under && look.strike ? MIXED : look.under || look.strike
  }
  const setLines = (to: string) => {
    if (s.words.now?.chosen.now?.part) s.words.now.setLines(to)
    else set('text-decoration')(to)
  }
  const setAll = (rules: Record<string, string>, group = '') =>
    s.change(
      s.picked.now.flatMap((id) => {
        const [inst = '', child] = id.split('/')
        return Object.entries(rules).map(
          ([k, value]): Op => ({ op: 'set', id: inst, key: child ? `over.${child}/style.${k}` : `style.${k}`, value }),
        )
      }),
      group,
    )
  /** The points of a drawing by hand go along with its size. */
  const setSize: Rules = (rules, group = '') => {
    const drawn = sizeOps(s, rules)
    const step = group ? `${group} size` : drawn.length > 0 ? s.fresh() : ''
    setAll(rules, step)
    s.change(drawn, step)
  }
  /** What the browser made of it, for values that are not set here. */
  const real = (key: string) => {
    s.beat.see()
    const el = s.canvas.el(props.s.picked.now[0] ?? '')
    return el ? getComputedStyle(el).getPropertyValue(key) : ''
  }
  const tokens = () => s.about.see().tokens
  const outside = createMemo(() => {
    s.beat.see()
    return strays(s, props.all.length === 1 ? (s.picked.see()[0] ?? '') : '')
  })
  const mark: Marks = (key) => <Mark s={s} of={outside().get(key)} />
  const drawn = createMemo(() => drawingsOf(props.all).length > 0)
  const lineColour = () => (
    <Color
      label="Colour of the lines"
      value={val('color')}
      empty={real('color')}
      tokens={tokens()}
      mark={mark('style.color')}
      set={set('color')}
    />
  )
  const isFrame = () => kind() === 'frame' || kind() === 'instance'
  const inLayout = () => {
    const { parent } = props.first
    return parent !== null && /flex|grid/.test(parent.display ?? '') && css('position') !== 'absolute'
  }
  const inside = () => props.first.inside !== ''
  const picked0 = () => s.picked.see()[0] ?? ''

  return (
    <>
      <div class="who-is">
        <input
          aria-label="Name"
          value={props.all.length > 1 ? `${props.all.length} things` : props.first.title}
          disabled={props.all.length > 1 || inside()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onChange={(e) => s.set('name', e.currentTarget.value)}
        />
        <button
          type="button"
          class="btn plain icon small"
          aria-label={node().hidden ? 'Show' : 'Hide'}
          title={node().hidden ? 'Show' : 'Hide'}
          onClick={() => (inside() ? s.set('hidden', node().hidden ? '' : 'true') : todo.flip(s, 'hidden'))}
        >
          <Icon of={node().hidden ? EyeOff : Eye} size={15} />
        </button>
      </div>
      <Show when={props.all.length === 1 && props.first.size !== ''}>
        <SizeNote s={s} seen={props.first} />
      </Show>
      <Show when={props.all.length === 1 && !inside()}>
        <SizesPart s={s} seen={props.first} />
      </Show>
      <Show when={inside() && props.first.size === ''}>
        <p class="note-line">This is part of a component. What you change here stays in this copy.</p>
      </Show>
      <ComponentPart s={s} node={props.first} />
      <Show when={kind() === 'live' && !inside()}>
        <LivePart s={s} id={picked0()} code={node().text ?? ''} />
      </Show>

      <Part title="Position">
        <Show when={!inLayout() && !inside()}>
          <Aligns s={s} />
          <Combines s={s} />
          <Show
            when={props.first.parent}
            fallback={
              <div class="pair">
                <Num label="X" title="From the left" value={val('left')} set={set('left')} />
                <Num label="Y" title="From the top" value={val('top')} set={set('top')} />
              </div>
            }
          >
            <PinRow s={s} axis="x" val={val} look={props.first.look} set={set} />
            <PinRow s={s} axis="y" val={val} look={props.first.look} set={set} />
          </Show>
        </Show>
        <div class="pair">
          <Num label={RotateCw} title="Rotation" unit="deg" value={val('rotate')} empty="0" set={set('rotate')} />
          <Show when={props.first.parent && /flex|grid/.test(props.first.parent.display ?? '') && !inside()}>
            <Pick
              title="In the layout or free"
              value={css('position') === 'absolute' ? 'absolute' : ''}
              options={[option('', 'In the layout'), option('absolute', 'Free')]}
              set={(to) => {
                const size = todo.sizeOf(s, picked0())
                if (to) setAll({ position: 'absolute', left: `${round(size.x)}px`, top: `${round(size.y)}px` })
                else setAll({ position: '', left: '', top: '', right: '', bottom: '' })
              }}
            />
          </Show>
        </div>
      </Part>

      <Part title="Size">
        <SizeRow s={s} side="width" seen={props.first} val={val} setAll={setSize} />
        <SizeRow s={s} side="height" seen={props.first} val={val} setAll={setSize} />
        <Show when={/grid/.test(props.first.parent?.display ?? '') && css('position') !== 'absolute'}>
          <CellRow css={css} val={val} set={set} setAll={setAll} />
        </Show>
        <Limits {...props} val={val} />
        <Show when={isFrame()}>
          <label class="check">
            <input
              type="checkbox"
              checked={css('overflow') === 'hidden'}
              onChange={(e) => set('overflow')(e.currentTarget.checked ? 'hidden' : '')}
            />{' '}
            Clip content
          </label>
        </Show>
        <Show when={!inside() && (kind() === 'image' || node().backdrop)}>
          <label class="check" title="It helps while you design, such as a screenshot of a game behind its menu">
            <input
              type="checkbox"
              checked={node().backdrop === true}
              onChange={(e) => s.set('backdrop', e.currentTarget.checked ? 'true' : '')}
            />{' '}
            Backdrop: not part of the code
          </label>
        </Show>
      </Part>

      <Show when={isFrame()}>
        <LayoutPart s={s} css={css} val={val} set={set} setAll={setAll} id={picked0()} />
      </Show>

      <Show when={kind() === 'text'}>
        <Part title="Text">
          <div class="font">
            <Text
              title="Font"
              value={val('font-family').replaceAll('"', '')}
              empty={real('font-family').split(',')[0]?.replaceAll('"', '')}
              list="fonts"
              mark={mark('style.font-family')}
              set={(to) => set('font-family')(quoted(s, to))}
            />
            <button
              type="button"
              class="btn plain icon small"
              title="Add a typeface"
              aria-label="Add a typeface"
              onClick={() => {
                const picked = s.picked.now
                s.bring.set({ files: [], use: (font) => s.set('style.font-family', `"${font}"`, '', picked) })
              }}
            >
              <Icon of={Upload} size={14} />
            </button>
          </div>
          <FontList s={s} id="fonts" values />
          <div class="pair">
            <div class="for-words" data-words="">
              <Pick
                title="Weight"
                value={part()?.look.weight ?? (val('font-weight') || real('font-weight'))}
                options={weights}
                set={setWords('weight', 'font-weight')}
              />
            </div>
            <Num
              label="A"
              title="Font size"
              value={val('font-size')}
              empty={real('font-size')}
              min={1}
              set={set('font-size')}
            />
          </div>
          <div class="pair">
            <Num
              label={Baseline}
              title="Line height"
              unit=""
              step={0.05}
              min={0}
              value={val('line-height')}
              empty={real('line-height')}
              set={set('line-height')}
            />
            <Num
              label="↔"
              title="Letter spacing"
              unit="px"
              step={0.1}
              value={val('letter-spacing')}
              empty={real('letter-spacing')}
              set={set('letter-spacing')}
            />
          </div>
          <div class="row wrap">
            <Choices
              title="Align"
              value={css('text-align')}
              options={[
                { id: 'left', text: 'Left', icon: AlignLeft },
                { id: 'center', text: 'Middle', icon: AlignCenter },
                { id: 'right', text: 'Right', icon: AlignRight },
                { id: 'justify', text: 'Both edges', icon: AlignJustify },
              ]}
              set={set('text-align')}
            />
            <div class="for-words" data-words="">
              <Choices
                title="Italic"
                value={part()?.look.slope ?? css('font-style')}
                options={[{ id: 'italic', text: 'Italic', icon: Italic }]}
                set={setWords('slope', 'font-style')}
              />
              <Choices
                title="Lines"
                value={linesNow()}
                options={[
                  { id: 'underline', text: 'Underline', icon: Underline },
                  { id: 'line-through', text: 'Strike through', icon: Strikethrough },
                ]}
                set={setLines}
              />
            </div>
          </div>
          <div class="for-words" data-words="">
            <Color
              label="Colour of the letters"
              value={part()?.look.color ?? val('color')}
              empty={real('color')}
              tokens={tokens()}
              mark={mark(part() ? 'text/color' : 'style.color')}
              set={setWords('color', 'color')}
            />
          </div>
          <Pick
            title="Letter case"
            value={css('text-transform')}
            options={[
              option('', 'As typed'),
              option('uppercase', 'All capitals'),
              option('capitalize', 'Each word'),
              option('lowercase', 'No capitals'),
            ]}
            set={set('text-transform')}
          />
        </Part>
      </Show>

      <Show when={kind() !== 'image' && canCrop()}>
        <Part title="Image">
          <div class="row">
            {changer()}
            {cropper()}
          </div>
        </Part>
      </Show>

      <Show when={kind() === 'image'}>
        <Part title="Image">
          <div class="row">
            {changer()}
            <Pick
              title="Image fit"
              value={css('object-fit')}
              options={[option('cover', 'Fill'), option('contain', 'Fit'), option('', 'Stretch')]}
              set={set('object-fit')}
            />
          </div>
          <Show when={canCrop()}>
            <div class="row">{cropper()}</div>
          </Show>
          <Text title="Image address" value={node().src ?? ''} mono set={(to) => s.set('src', to)} />
        </Part>
      </Show>

      <Show when={drawn()}>
        <LinesPart s={s} all={props.all}>
          {lineColour()}
        </LinesPart>
      </Show>
      <Show when={kind() !== 'text' && kind() !== 'image'}>
        <Part title={drawn() ? 'Behind it' : 'Fill'}>
          <Show when={kind() === 'svg' && !drawn()}>{lineColour()}</Show>
          <Fills {...props}>
            <Color
              label="Fill"
              value={val('background-color')}
              tokens={tokens()}
              mark={mark('style.background-color')}
              set={set('background-color')}
            />
          </Fills>
          <Marked
            s={s}
            what="Colours of the fill"
            of={[outside().get('style.background'), outside().get('style.background-image')]}
          />
        </Part>
      </Show>

      <Part title="Border and corners">
        <div class="pair">
          <Num
            label={SquareRoundCorner}
            title="Corner radius"
            value={val('border-radius')}
            empty="0"
            min={0}
            set={set('border-radius')}
          />
          <Num
            label={Square}
            title="Border width"
            value={val('border-width')}
            empty="0"
            min={0}
            set={(to, group) =>
              Number.parseFloat(to) > 0
                ? setAll({
                    'border-width': to,
                    'border-style': css('border-style') || 'solid',
                    'border-color': css('border-color') || '#d6dad8',
                  })
                : group === ''
                  ? setAll({ 'border-width': '', 'border-style': '', 'border-color': '' })
                  : set('border-width')('0px', group)
            }
          />
        </div>
        <Show when={css('border-width')}>
          <Color
            label="Colour of the line"
            value={val('border-color')}
            tokens={tokens()}
            mark={mark('style.border-color')}
            set={set('border-color')}
          />
          <Pick
            title="Border style"
            value={css('border-style')}
            options={[
              option('solid', 'Solid'),
              option('dashed', 'Dashed'),
              option('dotted', 'Dotted'),
              option('double', 'Double'),
            ]}
            set={set('border-style')}
          />
        </Show>
      </Part>

      <Part title="Effects" folded={!effects.some((k) => css(k))}>
        <div class="pair">
          <Num
            label={Blend}
            title="Opacity in percent"
            unit="%"
            min={0}
            value={percent(val('opacity'))}
            empty="100%"
            set={(to, group) =>
              set('opacity')(to === '' || to === '100%' ? '' : String(Math.min(1, Number.parseFloat(to) / 100)), group)
            }
          />
          <BlendMode {...props} />
        </div>
        <div class="pair">
          <Blur {...props} of="filter" />
          <Blur {...props} of="backdrop-filter" />
        </div>
        <MoreFilters {...props} of="filter" />
        <MoreFilters {...props} of="backdrop-filter" />
        <Shadows {...props} />
        <Marked s={s} what="Shadow" of={[outside().get('style.box-shadow')]} />
      </Part>

      <Show when={!inside()}>
        <LinkPart s={s} seen={props.first} mark={mark} />
      </Show>
      <StylesPart s={s} seen={props.first} mark={mark} />
      <Part title="Export code">
        <div class="row wrap">
          <button type="button" class="btn small" onClick={() => todo.copyCode(s, 'react')}>
            Copy React
          </button>
          <button type="button" class="btn small" onClick={() => todo.copyCode(s, 'html')}>
            Copy HTML
          </button>
          <Show when={!inside()}>
            <button type="button" class="btn small" onClick={() => saveGodot(s, picked0()).catch(tellWhy)}>
              Godot scene
            </button>
          </Show>
          <button type="button" class="btn small" onClick={() => todo.copyCode(s, 'css')}>
            Copy CSS
          </button>
          <Show when={s.stays}>
            <button
              type="button"
              class="btn small"
              title="Tell an agent about it: paste this into your chat with it"
              onClick={() => copyText(`${location.origin}/d/${s.file}?node=${picked0()}`)}
            >
              Copy link
            </button>
          </Show>
        </div>
      </Part>
    </>
  )
}

const percent = (value: string) => (/^[\d.]+$/.test(value) ? `${round(Number.parseFloat(value) * 100)}%` : value)

function Aligns(props: { s: Studio }) {
  const { s } = props
  const several = () => s.picked.see().length > 2
  const edges: { id: todo.Edge; text: string; icon: typeof AlignLeft }[] = [
    { id: 'left', text: 'Align to the left', icon: AlignStartVertical },
    { id: 'middle', text: 'Align to the middle', icon: AlignCenterVertical },
    { id: 'right', text: 'Align to the right', icon: AlignEndVertical },
    { id: 'top', text: 'Align to the top', icon: AlignStartHorizontal },
    { id: 'center', text: 'Align to the centre', icon: AlignCenterHorizontal },
    { id: 'bottom', text: 'Align to the bottom', icon: AlignEndHorizontal },
  ]
  return (
    <fieldset class="choices aligns" aria-label="Align">
      <For each={edges}>
        {(e) => (
          <button type="button" title={e.text} aria-label={e.text} onClick={() => todo.align(s, e.id)}>
            <Icon of={e.icon} size={15} />
          </button>
        )}
      </For>
      <Show when={several()}>
        <button
          type="button"
          title="Same space across"
          aria-label="Same space across"
          onClick={() => todo.spread(s, false)}
        >
          <Icon of={AlignHorizontalSpaceBetween} size={15} />
        </button>
        <button type="button" title="Same space down" aria-label="Same space down" onClick={() => todo.spread(s, true)}>
          <Icon of={AlignVerticalSpaceBetween} size={15} />
        </button>
      </Show>
    </fieldset>
  )
}

/** Two boxes that lie over each other, with the part that stays filled. */
const boxes = (part: string): IconNode => [
  ['path', { d: part, fill: 'currentColor', stroke: 'none' }],
  ['rect', { x: 4, y: 4, width: 11, height: 11, rx: 1 }],
  ['rect', { x: 9, y: 9, width: 11, height: 11, rx: 1 }],
]
const ways: { id: Way; text: string; keys: string; icon: IconNode }[] = [
  { id: 'union', text: 'Union', keys: 'Ctrl Alt U', icon: boxes('M4 4H15V9H20V20H9V15H4Z') },
  { id: 'subtract', text: 'Subtract', keys: 'Ctrl Alt S', icon: boxes('M4 4H15V9H9V15H4Z') },
  { id: 'intersect', text: 'Intersect', keys: 'Ctrl Alt I', icon: boxes('M9 9H15V15H9Z') },
  { id: 'exclude', text: 'Exclude', keys: 'Ctrl Alt X', icon: boxes('M4 4H15V9H9V15H4ZM15 9H20V20H9V15H15Z') },
]

/** Makes one drawing of several shapes. */
function Combines(props: { s: Studio }) {
  const { s } = props
  const can = () => {
    s.layers.see()
    return todo.canCombine(s, s.picked.see())
  }
  return (
    <Show when={can()}>
      <fieldset class="choices aligns" aria-label="Combine shapes">
        <For each={ways}>
          {(w) => (
            <button
              type="button"
              title={`${w.text} (${keys(w.keys)})`}
              aria-label={w.text}
              onClick={() => todo.combine(s, w.id)}
            >
              <Icon of={w.icon} size={15} />
            </button>
          )}
        </For>
      </fieldset>
    </Show>
  )
}

type Rules = (rules: Record<string, string>, group?: string) => void

const holds = {
  x: { start: 'Left', end: 'Right', both: 'Left and right', middle: 'Middle' },
  y: { start: 'Top', end: 'Bottom', both: 'Top and bottom', middle: 'Middle' },
}

/** Where a free node is in its frame, and which edges it keeps to when the frame gets another size. */
function PinRow(props: { s: Studio; axis: 'x' | 'y'; val: (k: string) => string; look: Style; set: Set }) {
  const near = () => (props.axis === 'x' ? 'left' : 'top')
  const far = () => (props.axis === 'x' ? 'right' : 'bottom')
  const hold = createMemo(() => holdsOf(props.look)[props.axis])
  const letter = () => props.axis.toUpperCase()
  return (
    <div class="pair">
      <Show
        when={hold() !== 'middle'}
        fallback={
          <Num
            label={letter()}
            title="From the middle"
            value={offMiddle(props.val(near()))}
            set={(to, group) => props.set(near())(fromMiddle(Number.parseFloat(to) || 0), group)}
          />
        }
      >
        <div class={hold() === 'both' ? 'pair' : ''}>
          <Show when={hold() !== 'end'}>
            <Num label={letter()} title={`From the ${near()}`} value={props.val(near())} set={props.set(near())} />
          </Show>
          <Show when={hold() !== 'start'}>
            <Num
              label={far().slice(0, 1).toUpperCase()}
              title={`From the ${far()}`}
              value={props.val(far())}
              set={props.set(far())}
            />
          </Show>
        </div>
      </Show>
      <Pick
        title={`Which edge it keeps to ${props.axis === 'x' ? 'across' : 'down'} when the frame gets another size`}
        value={hold()}
        options={(['start', 'end', 'both', 'middle'] as const).map((h) => option(h, holds[props.axis][h]))}
        set={(to) => {
          if (to === 'start' || to === 'end' || to === 'both' || to === 'middle') todo.pin(props.s, props.axis, to)
        }}
      />
    </div>
  )
}

/** The width or the height, and what decides about it: a number, the content, or the frame around. */
function SizeRow(props: {
  s: Studio
  side: 'width' | 'height'
  seen: Seen
  val: (key: string) => string
  setAll: Rules
}) {
  const wide = () => props.side === 'width'
  const parent = () => props.seen.parent
  const row = () => !(parent()?.['flex-direction'] ?? 'row').startsWith('column')
  const main = () => /flex/.test(parent()?.display ?? '') && row() === wide()
  const cross = () => /flex/.test(parent()?.display ?? '') && row() !== wide()
  const look = () => props.seen.look
  const inFlow = () => /flex|grid/.test(parent()?.display ?? '') && look().position !== 'absolute'
  const mode = (): string => {
    const v = props.val(props.side)
    if (inFlow() && main() && Number.parseFloat(look()['flex-grow'] ?? '0') > 0) return 'fill'
    if (v === '100%') return 'fill'
    if (v === '' && inFlow() && /grid/.test(parent()?.display ?? '')) return 'fill'
    if (
      inFlow() &&
      cross() &&
      v === '' &&
      (look()['align-self'] === 'stretch' || /^(stretch|normal|)$/.test(parent()?.['align-items'] ?? ''))
    )
      return 'fill'
    if (v === '' || v === 'auto' || v === 'fit-content' || v === 'max-content') return 'hug'
    return 'fixed'
  }
  const real = () => {
    props.s.beat.see()
    const size = todo.sizeOf(props.s, props.s.picked.see()[0] ?? '')
    return `${round(wide() ? size.w : size.h, 10)}px`
  }
  const change = (to: string) => {
    if (to === 'fixed') props.setAll({ [props.side]: real(), ...(main() ? { 'flex-grow': '', 'flex-basis': '' } : {}) })
    else if (to === 'hug')
      props.setAll({
        [props.side]: inFlow() && cross() ? 'fit-content' : wide() && !inFlow() ? 'max-content' : '',
        ...(main() ? { 'flex-grow': '', 'flex-basis': '' } : {}),
      })
    else if (inFlow() && main())
      props.setAll({
        [props.side]: '',
        'flex-grow': '1',
        'flex-basis': '0px',
        [wide() ? 'min-width' : 'min-height']: '0px',
      })
    else if (inFlow() && cross()) props.setAll({ [props.side]: '', 'align-self': 'stretch' })
    else props.setAll({ [props.side]: '100%' })
  }
  return (
    <div class="pair">
      <Num
        label={wide() ? 'W' : 'H'}
        title={wide() ? 'Width' : 'Height'}
        min={0}
        value={mode() === 'fixed' ? props.val(props.side) : ''}
        empty={real()}
        set={(to, group) =>
          group
            ? props.setAll({ [props.side]: to }, group)
            : props.setAll({ [props.side]: to, ...(main() ? { 'flex-grow': '', 'flex-basis': '' } : {}) })
        }
      />
      <Pick
        title={`What decides about the ${props.side}`}
        value={mode()}
        options={[
          option('fixed', 'Fixed'),
          option('hug', 'Fit content'),
          ...(parent() ? [option('fill', 'Fill the frame')] : []),
        ]}
        set={change}
      />
    </div>
  )
}

type Set = (key: string) => (to: string, group?: string) => void

function LayoutPart(props: {
  s: Studio
  id: string
  css: (k: string) => string
  val: (k: string) => string
  set: Set
  setAll: Rules
}) {
  const { s } = props
  const [each, setEach] = createSignal(false)
  const kind = () => {
    const display = props.css('display')
    if (display.includes('grid')) return 'grid'
    if (!display.includes('flex')) return ''
    return props.css('flex-direction').startsWith('column') ? 'column' : 'row'
  }
  const change = (to: string) => {
    if (to === '') {
      todo.freeze(s, props.id)
      return
    }
    if (kind() === '') {
      todo.layOut(s)
      if (to !== 'grid') return
    }
    if (to === 'grid')
      props.setAll({
        display: 'grid',
        'grid-template-columns': props.css('grid-template-columns') || 'repeat(2, minmax(0px, 1fr))',
        'flex-direction': '',
      })
    else
      props.setAll({
        display: 'flex',
        'flex-direction': to,
        'grid-template-columns': '',
        'grid-template-rows': '',
        'justify-items': '',
      })
  }
  const column = () => kind() === 'column'
  const across = () => (column() ? props.css('align-items') : props.css('justify-content')) || 'flex-start'
  const down = () => (column() ? props.css('justify-content') : props.css('align-items')) || 'flex-start'
  const spot = (x: string, y: string) =>
    props.setAll(column() ? { 'align-items': x, 'justify-content': y } : { 'justify-content': x, 'align-items': y })
  const sides = ['top', 'right', 'bottom', 'left']
  const same = () => sides.every((side) => props.css(`padding-${side}`) === props.css('padding-top'))
  return (
    <Part title="Layout">
      <div class="row">
        <Choices
          title="Layout"
          value={kind()}
          options={[
            { id: 'column', text: 'Down (Shift A)', icon: ArrowDown },
            { id: 'row', text: 'Across', icon: ArrowRight },
            { id: 'grid', text: 'Grid', icon: LayoutGrid },
          ]}
          set={change}
        />
        <Show when={kind() === 'row'}>
          <Choices
            title="Wrap"
            value={props.css('flex-wrap')}
            options={[{ id: 'wrap', text: 'Go on in a new line', icon: WrapText }]}
            set={props.set('flex-wrap')}
          />
        </Show>
      </div>
      <Show when={kind() === 'grid'}>
        <GridRows s={s} css={props.css} val={props.val} set={props.set} setAll={props.setAll} />
      </Show>
      <Show when={kind() === 'row' || kind() === 'column'}>
        <div class="pair high">
          <div class="nine">
            <For each={spots}>
              {(y) => (
                <For each={spots}>
                  {(x) => (
                    <button
                      type="button"
                      aria-label={`Put it at ${x}, ${y}`}
                      aria-pressed={across() === x && down() === y ? 'true' : 'false'}
                      onClick={() => spot(x, y)}
                    />
                  )}
                </For>
              )}
            </For>
          </div>
          <div class="stack-tight">
            <Num
              label={column() ? '↕' : '↔'}
              title="Gap"
              min={0}
              value={props.val('gap') || props.val(column() ? 'row-gap' : 'column-gap')}
              empty="0"
              set={(to, group) =>
                group ? props.set('gap')(to, group) : props.setAll({ gap: to, 'row-gap': '', 'column-gap': '' })
              }
            />
            <Pick
              title="Distribution"
              value={props.css('justify-content') === 'space-between' ? 'space-between' : ''}
              options={[option('', 'Packed'), option('space-between', 'Space between')]}
              set={props.set('justify-content')}
            />
            <Pick
              title="Alignment"
              value={props.css('align-items')}
              options={[
                option('', 'Stretch'),
                option('stretch', 'Stretch'),
                option('flex-start', 'Start'),
                option('center', 'Centre'),
                option('flex-end', 'End'),
                option('baseline', 'Baseline'),
              ]}
              set={props.set('align-items')}
            />
          </div>
        </div>
      </Show>
      <div class="pair">
        <Show
          when={each() || !same()}
          fallback={
            <Num
              label={Scan}
              title="Padding, all sides"
              min={0}
              value={props.val('padding-top')}
              empty="0"
              set={(to, group) => s.set('style.padding', to, group)}
            />
          }
        >
          <Num
            label="T"
            title="Padding, top"
            min={0}
            value={props.val('padding-top')}
            empty="0"
            set={props.set('padding-top')}
          />
          <Num
            label="R"
            title="Padding, right"
            min={0}
            value={props.val('padding-right')}
            empty="0"
            set={props.set('padding-right')}
          />
          <Num
            label="B"
            title="Padding, bottom"
            min={0}
            value={props.val('padding-bottom')}
            empty="0"
            set={props.set('padding-bottom')}
          />
          <Num
            label="L"
            title="Padding, left"
            min={0}
            value={props.val('padding-left')}
            empty="0"
            set={props.set('padding-left')}
          />
        </Show>
        <Show when={same()}>
          <button type="button" class="btn plain small" onClick={() => setEach(!each())}>
            <Icon of={each() ? Link : Unlink} size={14} /> {each() ? 'All sides' : 'Each side'}
          </button>
        </Show>
      </div>
    </Part>
  )
}

function LivePart(props: { s: Studio; id: string; code: string }) {
  const { s } = props
  const [open, setOpen] = createSignal(false)
  let field: HTMLTextAreaElement | undefined
  const keep = () => {
    if (field && field.value !== props.code) s.set('text', field.value, '', [props.id])
    setOpen(false)
  }
  return (
    <Part title="Live frame">
      <div class="row">
        <button type="button" class="btn small" onClick={() => s.canvas.use(props.id)}>
          Use it
        </button>
        <button type="button" class="btn small" onClick={() => setOpen(true)}>
          Code
        </button>
        <button type="button" class="btn small" onClick={() => todo.makeLayers(s, props.id, props.code)}>
          Make layers
        </button>
      </div>
      <p class="hint">Double-click it to use it. Press Escape to stop. For other changes, ask the agent.</p>
      <Show when={open()}>
        <Sheet title="Code of the live frame" wide close={() => setOpen(false)}>
          <textarea
            ref={field}
            class="input mono code"
            aria-label="Code"
            spellcheck={false}
            value={props.code}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) keep()
            }}
          />
          <div class="row end">
            <button type="button" class="btn plain" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" class="btn main" onClick={keep}>
              Save
            </button>
          </div>
        </Sheet>
      </Show>
    </Part>
  )
}

function ComponentPart(props: { s: Studio; node: Seen }) {
  const { s } = props
  const of = () => props.node.node.of ?? ''
  const shown = () => s.about.see().components.find((c) => c.id === of())
  const family = () => familyOf(s.about.see().components, of())
  const now = () => readVariant(shown()?.variant ?? '')
  const turn = (name: string, value: string) => {
    const to = closest(family(), now(), name, value)
    if (!to) return
    s.engine('swap', { id: props.node.node.id, to: to.id })
    s.changed()
  }
  const settle = (key: 'family' | 'variant', value: string) => s.set(key, value)
  return (
    <Switch>
      <Match when={props.node.inside === '' && props.node.node.kind === 'instance' && props.node.size === ''}>
        <Part title="Copy of a component">
          <div class="row">
            <span class="named">
              <Icon of={Component} size={14} /> {shown()?.family || shown()?.name || 'The component is gone'}
            </span>
          </div>
          <Show when={holderOf(s.about.see().components, of())?.stands_for}>
            {(code) => (
              <p class="hint">
                In code: {code().name} from {code().from}
              </p>
            )}
          </Show>
          <For each={properties(family())} keyed={(p) => p.name}>
            {(p) => (
              <div class="row variant">
                <span>{p().name}</span>
                <Pick
                  title={p().name}
                  value={now().get(p().name) ?? ''}
                  options={p().values.map((v) => ({ id: v, text: v }))}
                  set={(to) => turn(p().name, to)}
                />
              </div>
            )}
          </For>
          <div class="row">
            <Show when={!shown()?.origin}>
              <button
                type="button"
                class="btn small"
                onClick={() => {
                  s.pick([of()])
                  todo.showPicked(s, 1)
                }}
              >
                <Icon of={CornerUpLeft} size={14} /> Go to it
              </button>
            </Show>
            <button type="button" class="btn small" onClick={() => todo.detach(s)}>
              Make it independent
            </button>
          </div>
        </Part>
      </Match>
      <Match when={props.node.node.component && !props.node.inside}>
        <Part title="Component">
          <div class="row wrap">
            <button type="button" class="btn small" onClick={() => todo.place(s, props.node.node.id)}>
              <Icon of={Plus} size={14} /> Put a copy on the canvas
            </button>
            <button type="button" class="btn plain small" onClick={() => s.set('component', '')}>
              No component
            </button>
          </div>
          <Show when={props.node.node.family}>
            <label class="row variant">
              <span>Family</span>
              <input
                class="input"
                value={props.node.node.family}
                onChange={(e) => settle('family', e.currentTarget.value)}
              />
            </label>
            <label class="row variant">
              <span>Variant</span>
              <input
                class="input"
                value={props.node.node.variant}
                title="Properties with a value each, such as size=large, tone=quiet"
                onChange={(e) => settle('variant', e.currentTarget.value)}
              />
            </label>
          </Show>
          <div class="row">
            <button type="button" class="btn small" onClick={() => todo.addVariant(s)}>
              <Icon of={Plus} size={14} /> Add a variant
            </button>
          </div>
        </Part>
        <Show when={props.node.node.id} keyed>
          {(id) => <CodePart s={s} id={id} />}
        </Show>
      </Match>
    </Switch>
  )
}

const motions = [
  option('', 'At once'),
  option('fade', 'Fade'),
  option('from-right', 'From the right'),
  option('from-left', 'From the left'),
  option('from-bottom', 'From below'),
  option('from-top', 'From above'),
  option('move', 'Move layers'),
]
const speeds = [option('200', 'Fast'), option('350', 'Normal'), option('700', 'Slow'), option('1200', 'Very slow')]

/** Where a click leads when somebody plays the design, and how the node looks below the pointer. */
function LinkPart(props: { s: Studio; seen: Seen; mark: Marks }) {
  const { s } = props
  const boards = () => s.layers.see().filter((l) => l.depth === 0 && l.size === '')
  const rules = () =>
    (['hover', 'press'] as const).flatMap((state) =>
      Object.entries(props.seen.node[state] ?? {}).map(([key, value]) => ({ state, key, value })),
    )
  const link = () => props.seen.node.link ?? ''
  const web = () => link().startsWith('https://') || link().startsWith('mailto:')
  const [typing, setTyping] = createSignal(false)
  const kind = () => (props.seen.node.motion ?? '').split(' ')[0] ?? ''
  const ms = () => (props.seen.node.motion ?? '').split(' ')[1] ?? ''
  return (
    <Part
      title="Click, hover and press"
      folded={link() === '' && rules().length === 0}
      more={
        <button
          type="button"
          class="btn plain small"
          onClick={(e) =>
            menuUnder(e, [
              { text: 'Fill on hover', do: () => s.set('hover.background-color', '#e9f5ef') },
              { text: 'Text colour on hover', do: () => s.set('hover.color', accent()) },
              { text: 'Opacity on hover', do: () => s.set('hover.opacity', '0.8') },
              {
                text: 'Shadow on hover',
                do: () => s.set('hover.box-shadow', '0px 8px 24px rgba(0,0,0,0.14)'),
              },
              { text: 'Lift on hover', do: () => s.set('hover.translate', '0px -2px') },
              { text: 'Fill while pressed', line: true, do: () => s.set('press.background-color', accent()) },
              { text: 'Text colour while pressed', do: () => s.set('press.color', '#ffffff') },
              { text: 'Move down while pressed', do: () => s.set('press.translate', '0px 1px') },
            ])
          }
        >
          <Icon of={Plus} size={14} /> Hover or press
        </button>
      }
    >
      <Pick
        title="On click"
        value={web() || typing() ? 'web' : link()}
        options={[
          option('', 'No action'),
          option('back', 'Go back'),
          option('web', 'Open a web page'),
          ...boards().map((b) => option(`#${b.id}`, `Go to ${b.title}`)),
        ]}
        set={(to) => {
          setTyping(to === 'web')
          if (to !== 'web') s.set('link', to)
        }}
      />
      <Show when={link().startsWith('#')}>
        <div class="pair">
          <Pick
            title="How the next frame comes"
            value={kind()}
            options={motions}
            set={(to) => s.set('motion', to && `${to} ${ms() || 350}`)}
          />
          <Show when={kind()}>
            <Pick
              title="How long it takes"
              value={ms()}
              options={speeds.some((o) => o.id === ms()) ? speeds : [...speeds, option(ms(), `${ms()} ms`)]}
              set={(to) => s.set('motion', `${kind()} ${to}`)}
            />
          </Show>
        </div>
        <Show when={kind() === 'move'}>
          <p class="hint">Layers with the same name in both frames move to their new place. The others fade.</p>
        </Show>
      </Show>
      <Show when={web() || typing()}>
        <Text title="Address" mono value={web() ? link() : ''} empty="https://" set={(to) => s.set('link', to)} />
      </Show>
      <For each={rules()} keyed={(r) => `${r.state}.${r.key}`}>
        {(rule) => {
          const at = () => `${rule().state}.${rule().key}`
          const title = () => `${rule().key} ${rule().state === 'hover' ? 'on hover' : 'while pressed'}`
          return (
            <div class="row">
              <span class="key mono" title={title()}>
                {rule().state === 'press' ? '↓ ' : ''}
                {rule().key}
              </span>
              <Show
                when={/color$/.test(rule().key)}
                fallback={
                  <Text
                    title={title()}
                    mono
                    value={rule().value}
                    mark={props.mark(at())}
                    set={(to) => s.set(at(), to)}
                  />
                }
              >
                <Color
                  label={title()}
                  value={rule().value}
                  tokens={s.about.see().tokens}
                  mark={props.mark(at())}
                  set={(to, group) => s.set(at(), to, group)}
                />
              </Show>
              <button
                type="button"
                class="btn plain icon small"
                aria-label={`Take ${title()} away`}
                onClick={() => s.set(at(), '')}
              >
                <Icon of={Minus} size={14} />
              </button>
            </div>
          )
        }}
      </For>
    </Part>
  )
}

/** Every style as it is, for whatever the parts above do not have. */
function StylesPart(props: { s: Studio; seen: Seen; mark: Marks }) {
  const { s } = props
  return (
    <Part title={`All styles (${Object.keys(props.seen.look).length})`} folded>
      <div class="styles">
        <For each={Object.keys(props.seen.look)}>
          {(key) => (
            <>
              <span class="key mono">{key}</span>
              <Text
                title={key}
                mono
                value={props.seen.look[key] ?? ''}
                mark={props.mark(`style.${key}`)}
                set={(to) => s.set(`style.${key}`, to)}
              />
            </>
          )}
        </For>
      </div>
      <input
        class="input mono"
        placeholder="Add a rule, such as mix-blend-mode: multiply"
        aria-label="Add a rule"
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key !== 'Enter') return
          for (const rule of e.currentTarget.value.split(';')) {
            const at = rule.indexOf(':')
            if (at > 0) s.set(`style.${rule.slice(0, at).trim()}`, rule.slice(at + 1).trim())
          }
          e.currentTarget.value = ''
        }}
      />
    </Part>
  )
}
