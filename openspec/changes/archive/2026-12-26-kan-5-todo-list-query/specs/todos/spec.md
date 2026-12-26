## MODIFIED Requirements

### Requirement: List todos
`GET /todos` SHALL return 200 with `{"data": [...], "total": n, "page": n, "limit": n}`. `data` holds the requested page of matching todos, each with its subtasks, in creation order unless `sort` or `order` says otherwise. `total` is the number of matching todos across all pages. Unknown query parameters are ignored.

#### Scenario: Order and total (AC1)
- **WHEN** three todos were created, the first then updated, and `GET /todos` is sent
- **THEN** `data` is in creation order, `total` is 3, `page` is 1 and `limit` is 20

#### Scenario: Empty list (AC1)
- **WHEN** no todos exist
- **THEN** the response is 200 `{"data":[],"total":0,"page":1,"limit":20}`

#### Scenario: Existing behaviour kept (AC8)
- **WHEN** at most 20 todos exist and `GET /todos` is sent without parameters
- **THEN** `data` holds the same todos, fields and order as before this change

## ADDED Requirements

### Requirement: Filter todos
`GET /todos` SHALL return only todos that match every filter sent among `status`, `priority`, `categoryId`, `search` and `overdue`. `status` and `priority` values MUST be matched without regard to case.

#### Scenario: Each filter alone (AC1)
- **WHEN** only one of `status=DONE`, `priority=HIGH` or `categoryId=<existing id>` is sent
- **THEN** `data` holds exactly the todos with that value and `total` is their number

#### Scenario: Filters combined (AC1)
- **WHEN** `status`, `priority`, `categoryId`, `search` and `overdue=true` are sent together
- **THEN** only todos matching all of them are returned, and a todo failing any one is left out

#### Scenario: Case of status and priority (AC2)
- **WHEN** `status=in_progress&priority=High` is sent
- **THEN** the result is the same as for `status=IN_PROGRESS&priority=HIGH`

#### Scenario: Unknown category (AC7)
- **WHEN** `categoryId` is `999999`, `abc` or empty
- **THEN** the response is 200 with `data` `[]` and `total` 0

### Requirement: Search todos
`search` SHALL match todos whose title or description contains the text, without regard to case, including non-English letters. Every character of the text MUST be taken literally. An empty `search` has no effect.

#### Scenario: Title or description (AC1, AC2)
- **WHEN** `search=DeMo` is sent
- **THEN** todos with `demo` in the title or in the description are returned, and others are not

#### Scenario: Non-English letters (AC2)
- **WHEN** a todo is titled `Écrire` and `search=écrire` is sent
- **THEN** that todo is returned

#### Scenario: Special characters (AC1)
- **WHEN** `search` is `%`, `_` or `'`
- **THEN** only todos containing that character are returned

### Requirement: Overdue filter
`overdue=true` SHALL return only todos whose `dueDate` is before the current UTC date and whose `status` is not `DONE`. `overdue=false` has no effect.

#### Scenario: Overdue todos (AC1)
- **WHEN** `overdue=true` is sent
- **THEN** unfinished todos due before today are returned, and `DONE` todos, todos due today or later and todos without a due date are not

#### Scenario: False (AC1)
- **WHEN** `overdue=false` is sent
- **THEN** the result is the same as without `overdue`

### Requirement: Sort todos
`sort` SHALL accept `createdAt` (default), `dueDate` or `priority`, and `order` `asc` (default) or `desc`. Priority ranks `LOW`, `MEDIUM`, `HIGH` ascending. Todos without a due date MUST come last for `sort=dueDate` in both orders. Equal priorities or due dates stay in creation order in both orders.

#### Scenario: Priority (AC3)
- **WHEN** `sort=priority` is sent
- **THEN** `LOW` todos come first, then `MEDIUM`, then `HIGH`, and `order=desc` gives `HIGH`, `MEDIUM`, `LOW`, with ties in creation order both times

#### Scenario: Due date (AC4)
- **WHEN** `sort=dueDate` is sent with `order=asc` or `order=desc`
- **THEN** dated todos are ordered by `dueDate` in that direction, undated todos come last and ties stay in creation order

#### Scenario: Creation order (AC5)
- **WHEN** `order=desc` is sent without `sort`
- **THEN** the newest todo comes first

### Requirement: Paginate todos
`page` SHALL start at 1 (default 1) and `limit` SHALL be 1 to 100 (default 20). Pages are cut after filtering and sorting, and the response MUST state the `page` and `limit` used.

#### Scenario: Pages (AC5)
- **WHEN** 5 todos match and `limit=2&page=3` is sent
- **THEN** `data` holds only the fifth, `total` is 5, `page` is 3 and `limit` is 2

#### Scenario: Past the end (AC5)
- **WHEN** `page` is beyond the last page, however large
- **THEN** the response is 200 with `data` `[]` and the full `total`

#### Scenario: Limit bounds (AC5)
- **WHEN** 101 todos exist and `limit` is omitted, `1` or `100`
- **THEN** `data` holds 20, 1 or 100 todos and `total` is 101

### Requirement: Query validation
An invalid `status`, `priority`, `overdue`, `sort`, `order`, `page` or `limit`, including an empty or repeated parameter, MUST return 400 with that parameter's message. If several are invalid, the first in that list decides. `overdue`, `sort` and `order` values are case-sensitive.

#### Scenario: Invalid status and priority (AC6)
- **WHEN** `status=DOING` or `priority=URGENT` is sent
- **THEN** the response is 400 `{"error":"Invalid status. Allowed values: TODO, IN_PROGRESS, DONE"}` or `{"error":"Invalid priority. Allowed values: LOW, MEDIUM, HIGH"}`

#### Scenario: Invalid overdue (AC6)
- **WHEN** `overdue=yes` or `overdue=TRUE` is sent
- **THEN** the response is 400 `{"error":"Invalid overdue. Allowed values: true, false"}`

#### Scenario: Invalid sort and order (AC6)
- **WHEN** `sort=title` or `order=up` is sent
- **THEN** the response is 400 `{"error":"Invalid sort. Allowed values: createdAt, dueDate, priority"}` or `{"error":"Invalid order. Allowed values: asc, desc"}`

#### Scenario: Invalid page (AC6)
- **WHEN** `page` is `0`, `-1`, `1.5`, `abc` or empty
- **THEN** the response is 400 `{"error":"Invalid page. Use a number from 1"}`

#### Scenario: Invalid limit (AC6)
- **WHEN** `limit` is `0`, `101`, `1.5`, `abc` or empty
- **THEN** the response is 400 `{"error":"Invalid limit. Use a number from 1 to 100"}`

#### Scenario: Repeated parameter (AC6)
- **WHEN** `status=TODO&status=DONE` is sent
- **THEN** the response is 400 with the status message
