# Public functions

Declare the return type of each exported function.

```ts
// BAD
export function area(side: number) { return side * side; }
// GOOD
export function area(side: number): number { return side * side; }
```
