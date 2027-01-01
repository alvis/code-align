# Quality rules

Every call to `publish()` must be preceded on every path by a call to `validate()` in the same function.

Never mutate parameters.

Every function signature must declare its return type.

Never call `archive()` from `tools`.
