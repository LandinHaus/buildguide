# Format version of the guide data

Status: accepted.

## Context

A guide is one JSON file that the browser components, the Docusaurus plugin and the check read. Before this record, the data carried no version. A reader could not tell data written for a later format from data with mistakes, and a reader that knew fewer keys would draw part of a guide and drop the rest without a word.

Saved progress lives in `localStorage` under tick keys built from the data: `bom-<id>:<part>`, `step-<id>`, `asm-<id>` and `<prefix>-<no>:<a>:<b>`. Any change to those values drops the saved ticks, whatever the format version.

## Decision

1. Every guide states `formatVersion`. This format is version 1. The schema requires the key and allows only `1`. The check module exports `FORMAT_VERSION` and `versionProblem(data)`.
2. Ids, numbers and ends are persistent identifiers. A format version never changes how a tick key is built from them.
3. An added key, a new value of a closed set or a changed meaning raises the version. Removing a key raises it too.
4. A reader refuses data of a version it does not read, whole: it reports or shows nothing else of the file.
   - The check and `check(data)` return one line that names the data's version (or says the key is missing) and the one the check reads, and no other problem.
   - The Docusaurus plugin checks the version before the schema and fails the build with that line.
   - The browser components show `Guide data unavailable.` for any version other than 1.
5. The check and the plugin also refuse data without `formatVersion`. The browser components read such data as format 1, so a page published before the key keeps working.

## Rejected

- Readers that ignore unknown keys: a guide would lose connections or steps without a message, and ticks could attach to the wrong things.
- A semantic version string (`"1.2.0"`): the format has no compatible additions, since every added key raises the version, so one integer says it all.
- Refusing data without the key in the browser as well: every published page would break when its site updates core, before its data was ever checked again.

## Consequences

- Every guide file, example and test fixture carries `"formatVersion": 1`.
- A format 2 needs a new schema, a check that reads it, and browser components that read it, released together.
- A guide written for format 2 shows `Guide data unavailable.` on a page with format 1 components, until the page updates core.
