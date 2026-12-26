import { Show } from 'solid-js'
import { NAME } from '../brand'
import { answerInsights, asking } from '../insights'
import { me } from '../me'

/** Asks whether we may see how somebody uses the app. Both answers look the same, and nothing is counted before a yes. */
export const AskInsights = () => (
  <Show when={asking()}>
    <section class="ask-insights" aria-label="Analytics">
      <p>
        <strong>May we see how you use {NAME}?</strong> We would record the views that you open and the tools that you
        use, with your email address when you are logged in. It stays on our own server, without your designs, and you
        can change your answer under Analytics.{' '}
        <Show when={me()?.papers.includes('privacy')}>
          <a href="/privacy" target="_self">
            Privacy
          </a>
        </Show>
      </p>
      <div class="row">
        <button type="button" class="btn" onClick={() => answerInsights(false)}>
          No
        </button>
        <button type="button" class="btn" onClick={() => answerInsights(true)}>
          Yes
        </button>
      </div>
    </section>
  </Show>
)
