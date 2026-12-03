<script lang="ts">
  import { onMount } from 'svelte'
  import { sortable } from '../../lib/actions/sortable'
  import { parseTaktExport } from '../../lib/habits/data'
  import { weekdayLong, type Weekday } from '../../lib/habits/date'
  import { habitColor } from '../../lib/habits/colors'
  import { describeSchedule } from '../../lib/habits/format'
  import {
    checkPermissions,
    isNative,
    openExactAlarmSettings,
    requestPermissions,
    testNotification,
    type PermissionState,
  } from '../../lib/habits/native'
  import { i18n, t } from '../../lib/i18n/i18n.svelte'
  import { habits } from '../../lib/stores/habits.svelte'
  import Icon from '../Icon.svelte'
  import Switch from '../Switch.svelte'
  import Segmented from '../ui/Segmented.svelte'
  import WeekdayPicker from '../ui/WeekdayPicker.svelte'

  let perm = $state<PermissionState>({ notifications: true, exact: true })
  let message = $state<{ text: string; error?: boolean }>()
  let fileInput: HTMLInputElement | undefined = $state()

  const refresh = async () => (perm = await checkPermissions())
  onMount(() => {
    if (!isNative) return
    void refresh()
    // Back from the system settings: read the state again.
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  })

  const daily = $derived(habits.settings.dailyReminder)

  async function importTakt(text: string) {
    message = undefined
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      message = { text: t('habits.import.invalid'), error: true }
      return
    }
    const data = parseTaktExport(raw)
    if (!data) {
      message = { text: t('habits.import.invalid'), error: true }
      return
    }
    const hasData = habits.habits.length > 0 || habits.todos.length > 0
    if (hasData && !confirm(t('habits.import.confirm'))) return
    await habits.importData(data)
    message = {
      text: t('habits.import.done', {
        routines: data.habits.length,
        todos: data.todos.length,
        days: Object.keys(data.logs).length,
      }),
    }
  }

  async function fromFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (file) await importTakt(await file.text())
  }

  async function fromClipboard() {
    try {
      await importTakt(await navigator.clipboard.readText())
    } catch {
      message = { text: t('habits.import.invalid'), error: true }
    }
  }
</script>

<section class="flex flex-col gap-5 card p-4">
  <h2 class="flex items-center gap-2 font-semibold">
    <Icon name="listChecks" class="size-5 text-muted" />
    {t('habits.settings.title')}
  </h2>

  <label class="flex items-center justify-between gap-4">
    <span>
      <span class="block">{t('habits.settings.dayStart')}</span>
      <span class="block text-xs text-muted">{t('habits.settings.dayStartHint')}</span>
    </span>
    <select
      class="field w-28"
      value={habits.settings.dayStartHour}
      onchange={(e) => habits.updateSettings({ dayStartHour: Number(e.currentTarget.value) })}
    >
      {#each [0, 1, 2, 3, 4, 5, 6] as hour (hour)}
        <option value={hour}>{t('habits.settings.hour', { hour })}</option>
      {/each}
    </select>
  </label>

  <div class="flex flex-col gap-2">
    <span>{t('habits.settings.weekStart')}</span>
    <Segmented
      value={habits.settings.weekStart}
      label={t('habits.settings.weekStart')}
      options={[1, 7].map((d) => ({
        value: d as Weekday,
        label: weekdayLong(d as Weekday, i18n.locale),
      }))}
      onchange={(weekStart) => habits.updateSettings({ weekStart })}
    />
  </div>

  <Switch
    label={t('habits.settings.collapseDone')}
    checked={habits.settings.collapseDone}
    onchange={(collapseDone) => habits.updateSettings({ collapseDone })}
  />

  <Switch
    label={t('habits.settings.gymBag')}
    checked={habits.settings.gymBag}
    onchange={(gymBag) => habits.updateSettings({ gymBag })}
  />

  {#if habits.settings.gymBag}
    <div class="flex flex-col gap-2">
      <span>
        <span class="block">{t('habits.settings.gymDays')}</span>
        <span class="block text-xs text-muted">{t('habits.settings.gymDaysHint')}</span>
      </span>
      <WeekdayPicker
        bind:value={() => habits.settings.gymDays, (gymDays) => habits.updateSettings({ gymDays })}
        weekStart={habits.settings.weekStart}
        size="sm"
      />
    </div>
  {/if}

  {#if habits.habits.length > 1}
    <div class="flex flex-col gap-1">
      <span class="label">{t('habits.settings.order')}</span>
      <ul class="flex flex-col" use:sortable={{ onmove: (from, to) => habits.moveHabit(from, to) }}>
        {#each habits.habits as habit (habit.id)}
          <li
            data-sort
            class="flex min-h-12 items-center gap-2 border-b border-line/60 py-1 last:border-0"
          >
            <span
              data-handle
              class="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center text-muted"
              role="img"
              aria-label={t('habits.editor.drag')}
            >
              <Icon name="grip" class="size-[18px]" />
            </span>
            <span class="size-2.5 shrink-0 rounded-full" style:background={habitColor(habit.color)}
            ></span>
            <span class="min-w-0 flex-1">
              <span class="block truncate">{habit.title}</span>
              <span class="block text-xs text-muted">
                {habit.archived
                  ? t('habits.paused')
                  : describeSchedule(habit.schedule, habits.settings.weekStart, i18n.locale)}
              </span>
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</section>

<section class="flex flex-col gap-5 card p-4">
  <h2 class="flex items-center gap-2 font-semibold">
    <Icon name="bell" class="size-5 text-muted" />
    {t('habits.settings.reminders')}
  </h2>
  {#if !isNative}
    <p class="text-sm text-muted">{t('habits.settings.androidOnly')}</p>
  {:else}
    {#if !perm.notifications}
      <p class="text-sm text-muted">{t('habits.settings.noPermission')}</p>
      <button
        type="button"
        class="btn-primary self-start"
        onclick={async () => (perm = await requestPermissions())}
      >
        {t('habits.settings.allow')}
      </button>
    {/if}
    {#if !perm.exact}
      <p class="text-sm text-muted">{t('habits.settings.exact')}</p>
      <button
        type="button"
        class="btn-secondary self-start"
        onclick={() => openExactAlarmSettings()}
      >
        <Icon name="alarm" class="size-4" />
        {t('habits.settings.openExact')}
      </button>
    {/if}
    <Switch
      label={t('habits.settings.daily')}
      hint={t('habits.settings.dailyHint')}
      checked={!!daily}
      onchange={(on) => habits.updateSettings({ dailyReminder: on ? daily || '18:00' : '' })}
    />
    {#if daily}
      <div class="flex items-center justify-between gap-4">
        <span class="text-sm text-muted">{t('habits.settings.time')}</span>
        <input
          class="field w-32"
          type="time"
          value={daily}
          onchange={(e) =>
            e.currentTarget.value &&
            habits.updateSettings({ dailyReminder: e.currentTarget.value })}
        />
      </div>
      <Switch
        label={t('habits.settings.countRoutines')}
        checked={habits.settings.summaryRoutines}
        onchange={(summaryRoutines) => habits.updateSettings({ summaryRoutines })}
      />
    {/if}
    <Switch
      label={t('habits.settings.sticky')}
      hint={t('habits.settings.stickyHint')}
      checked={habits.settings.stickyReminders}
      onchange={(stickyReminders) => habits.updateSettings({ stickyReminders })}
    />
    <p class="text-xs text-muted">{t('habits.settings.tip')}</p>
    <button
      type="button"
      class="btn-secondary self-start"
      onclick={() => testNotification(t('habits.title'), t('habits.settings.testBody'), 5000)}
    >
      <Icon name="bellRing" class="size-4" />
      {t('habits.settings.test')}
    </button>
  {/if}
</section>

<section class="flex flex-col gap-3 card p-4">
  <h2 class="font-semibold">{t('habits.import.title')}</h2>
  <p class="text-sm text-muted">{t('habits.import.hint')}</p>
  <div class="flex flex-wrap gap-2">
    <button type="button" class="btn-secondary" onclick={() => fileInput?.click()}>
      <Icon name="upload" class="size-4" />
      {t('habits.import.file')}
    </button>
    <button type="button" class="btn-secondary" onclick={fromClipboard}>
      {t('habits.import.paste')}
    </button>
    <input
      bind:this={fileInput}
      type="file"
      accept="application/json,.json"
      class="hidden"
      onchange={fromFile}
    />
  </div>
  {#if message}
    <p
      class={[
        'rounded-lg px-3 py-2 text-sm',
        message.error ? 'bg-rose-500/10 text-danger' : 'bg-emerald-500/10 text-success',
      ]}
      role="status"
    >
      {message.text}
    </p>
  {/if}
</section>
