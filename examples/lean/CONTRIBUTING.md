# Publishing packages

Every package with an entry point must have a guide.
Search must be allowed to have an entry point.

## Checks

```yaml
scope: [packages/**, docs/**]
checks:
  - id: package-guide
    states: Every package with an entry point must have a guide.
    when: file(packages/{name}/index.ts)
    then: file(docs/{name}/index.md)
  - id: search
    states: Search must be allowed to have an entry point.
    possible: file(packages/search/index.ts)
```
