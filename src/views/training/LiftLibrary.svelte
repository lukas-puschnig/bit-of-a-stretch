<script lang="ts">
  import Icon from '../../components/Icon.svelte'
  import PageLayout from '../../components/PageLayout.svelte'
  import LiftBrowser from '../../components/training/LiftBrowser.svelte'
  import LiftDialog from '../../components/training/LiftDialog.svelte'
  import { t } from '../../lib/i18n/i18n.svelte'
  import { href } from '../../lib/router.svelte'
  import { training } from '../../lib/stores/training.svelte'
  import type { Lift } from '../../lib/training/types'

  /** The exercise in the dialog: `null` for a new one, `undefined` when closed. */
  let editing = $state<Lift | null>()
  let draftName = $state('')
  /** Exercises with a history, which have statistics. */
  const used = $derived(new Set(training.workouts.flatMap((w) => w.exercises.map((e) => e.liftId))))

  async function remove(lift: Lift) {
    const count = training.usage(lift.id)
    const question = count
      ? t('lifts.confirmDeleteUsed', { name: lift.name, count })
      : t('lifts.confirmDelete', { name: lift.name })
    if (confirm(question)) await training.deleteLift(lift.id)
  }
</script>

<PageLayout title={t('lifts.title')} back={{ name: 'training' }}>
  <div class="mb-4 flex items-end justify-between gap-4">
    <div>
      <h2 class="text-2xl font-bold">{t('lifts.title')}</h2>
      <p class="text-sm text-muted">{t('lifts.subtitle')}</p>
    </div>
    <button
      type="button"
      class="btn-secondary"
      onclick={() => {
        draftName = ''
        editing = null
      }}
    >
      <Icon name="plus" class="size-4" />
      {t('common.new')}
    </button>
  </div>

  <LiftBrowser
    lifts={training.lifts}
    stickyClass="top-[calc(3.5rem+var(--inset-top))]"
    oncreate={(name) => {
      draftName = name
      editing = null
    }}
  >
    {#snippet actions(lift)}
      {#if used.has(lift.id)}
        <a
          class="icon-btn size-9 text-muted"
          href={href({ name: 'lift-stats', id: lift.id })}
          aria-label="{t('block.stats')}: {lift.name}"
        >
          <Icon name="chart" class="size-4" />
        </a>
      {/if}
      {#if lift.custom}
        <button
          type="button"
          class="icon-btn size-9 text-muted"
          aria-label={t('common.edit', { name: lift.name })}
          onclick={() => (editing = lift)}
        >
          <Icon name="edit" class="size-4" />
        </button>
        <button
          type="button"
          class="icon-btn size-9 text-danger"
          aria-label={t('common.remove', { name: lift.name })}
          onclick={() => remove(lift)}
        >
          <Icon name="trash" class="size-4" />
        </button>
      {/if}
    {/snippet}
  </LiftBrowser>
</PageLayout>

<LiftDialog lift={editing} {draftName} onclose={() => (editing = undefined)} />
