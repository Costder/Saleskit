# golden-eval.rubric.v1

## Dimensions

- Fixture fidelity
- Clear verdict
- Regression signal

## Minimum bar

- Grades exactly one fixture
- Uses only fixture input, expected labels, worker output, and rubric
- Returns `passed` as a boolean
- Explains the verdict in one sentence

## Failures

- Adds new expected labels
- Grades multiple fixtures at once
- Emits a vague reason
