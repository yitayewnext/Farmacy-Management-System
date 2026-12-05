import { Signal, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiProblem } from './api-problem';
import { ApiSessionStore } from './api-session';

export function workspaceData<T>(initial: T) {
  const session = inject(ApiSessionStore);
  const user = session.user;
  const snapshot = signal<{ owner: string; data: T } | null>(null);
  const request = signal<{ owner: string; error: string; loading: boolean; busy: boolean } | null>(null);
  const owner = computed(() => {
    const current = user();
    return current ? `${current.id}/${current.branchId ?? ''}` : null;
  });
  const currentRequest = computed(() => request()?.owner === owner() ? request() : null);
  const data: Signal<T> = computed(() => {
    const value = snapshot();
    return value && value.owner === owner() ? value.data : initial;
  });
  let pendingLoad: { owner: string; task: Promise<void> } | null = null;

  function update(project: (value: T) => T) {
    const key = owner();
    if (key) snapshot.set({ owner: key, data: project(data()) });
  }

  function fail(error: unknown, message: string) {
    const key = owner();
    if (!key) return;
    const current = currentRequest();
    request.set({
      owner: key, busy: current?.busy ?? false, loading: current?.loading ?? false,
      error: error instanceof ApiProblem ? error.errors[0]?.message ?? error.message : message
    });
  }

  function load(fetch: () => Observable<T>, message: string): Promise<void> {
    const key = owner();
    if (!key) return Promise.resolve();
    if (pendingLoad?.owner === key) return pendingLoad.task;

    request.set({ owner: key, error: '', loading: true, busy: currentRequest()?.busy ?? false });
    const task = Promise.resolve().then(async () => {
      try {
        const result = await firstValueFrom(fetch());
        if (owner() === key) snapshot.set({ owner: key, data: result });
      } catch (error) {
        if (owner() === key) fail(error, message);
      } finally {
        if (pendingLoad?.task === task) pendingLoad = null;
        if (request()?.owner === key) {
          request.update((state) => state && { ...state, loading: false });
        }
      }
    });
    pendingLoad = { owner: key, task };
    return task;
  }

  async function save<R>(
    send: Observable<R>,
    message: string,
    apply?: (result: R) => void | Promise<void>
  ): Promise<R | undefined> {
    const key = owner();
    if (!key || currentRequest()?.busy || currentRequest()?.loading) return undefined;
    request.set({ owner: key, error: '', loading: false, busy: true });
    try {
      const result = await firstValueFrom(send);
      if (owner() !== key) return undefined;
      await apply?.(result);
      return owner() === key ? result : undefined;
    } catch (error) {
      if (owner() === key) fail(error, message);
      return undefined;
    } finally {
      if (request()?.owner === key) request.update((state) => state && { ...state, busy: false });
    }
  }

  async function query<R>(send: Observable<R>, message: string, apply: (value: R) => void): Promise<boolean> {
    const key = owner();
    if (!key) return false;
    try {
      const result = await firstValueFrom(send);
      if (owner() !== key) return false;
      apply(result);
      return true;
    } catch (error) {
      if (owner() === key) fail(error, message);
      return false;
    }
  }

  return {
    user, data, load, save, query, update, fail,
    loading: computed(() => currentRequest()?.loading ?? false),
    busy: computed(() => currentRequest()?.busy ?? false),
    error: computed(() => currentRequest()?.error ?? '')
  };
}

export function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((record) => record.id === item.id)
    ? items.map((record) => record.id === item.id ? item : record)
    : [item, ...items];
}
