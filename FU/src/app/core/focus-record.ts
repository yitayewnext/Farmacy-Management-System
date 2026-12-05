import { Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { combineLatest, distinctUntilChanged, filter, map } from 'rxjs';

export function focusRecord<T extends { id: string }>(
  route: ActivatedRoute,
  parameter: string,
  records: Signal<T[]>,
  focus: (record: T) => void
): void {
  combineLatest([route.queryParamMap, toObservable(records)]).pipe(
    map(([params, items]) => {
      const id = params.get(parameter);
      return {
        id,
        navigation: params.get('focus'),
        record: id ? items.find((item) => item.id === id) : undefined
      };
    }),
    distinctUntilChanged((left, right) =>
      left.id === right.id && left.navigation === right.navigation && !!left.record === !!right.record
    ),
    filter((result): result is typeof result & { record: T } => !!result.record),
    takeUntilDestroyed()
  ).subscribe(({ record }) => focus(record));
}
