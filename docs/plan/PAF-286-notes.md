# PAF-286 notes (for the development log)

2026-12-28, test stack A, migration `20261228090000_match_list_filters.sql`.

## Old and new function on the same data

One rolled-back transaction: the saved live body recreated as `list_match_events_old`, 12 events
(full group, pending / declined / expired / accepted-waiting / rejected / organizer-cancelled
invitations, cancelled match, reconfirmation, past played / invited-only / cancelled) and eight
callers, on `available`, `my` and `past`, one `as_of`, limit 50.

Result: only the invitation rule and the four new keys differ. `caller_requires_approval` did not
differ. Grants are unchanged (`postgres`, `service_role`, `authenticated`); one version exists.

```text
== rows compared per caller and entry (old/new)
    name     |   entry   | old_rows | new_rows 
-------------+-----------+----------+----------
 organizer   | available |        6 |        6
 organizer   | my        |        9 |        9
 organizer   | past      |        3 |        3
 player      | available |        6 |        6
 player      | my        |        3 |        3
 player      | past      |        2 |        2
 reserve     | available |        6 |        6
 reserve     | my        |        1 |        1
 reserve     | past      |        0 |        0
 invited     | available |        6 |        6
 invited     | my        |        7 |        3
 invited     | past      |        2 |        0
 member      | available |        6 |        6
 member      | my        |        0 |        0
 member      | past      |        0 |        0
 outsider    | available |        6 |        6
 outsider    | my        |        0 |        0
 outsider    | past      |        0 |        0
 admin       | available |        6 |        6
 admin       | my        |        0 |        0
 admin       | past      |        0 |        0
 provisional | available |        0 |        0
 provisional | my        |        0 |        0
 provisional | past      |        0 |        0
(24 rows)

== rows only in one version
  name   | entry |          label           |   case   
---------+-------+--------------------------+----------
 invited | my    | inv_accepted_rejected    | only old
 invited | my    | inv_cancelled_by_org     | only old
 invited | my    | inv_declined             | only old
 invited | my    | inv_expired_cutoff       | only old
 invited | past  | past_cancelled           | only old
 invited | past  | past_invite_only_invited | only old
(6 rows)

== differing values of existing keys
  name   |   entry   |         label         |     key      |    old    | new  
---------+-----------+-----------------------+--------------+-----------+------
 invited | available | inv_accepted_rejected | caller_badge | "invited" | null
 invited | available | inv_accepted_waiting  | caller_badge | "invited" | null
 invited | available | inv_declined          | caller_badge | "invited" | null
 invited | my        | inv_accepted_waiting  | caller_badge | "invited" | null
(4 rows)

== keys added or removed
 change |            k            
--------+-------------------------
 added  | caller_group_number
 added  | caller_invitation
 added  | caller_participation
 added  | caller_reserve_position
(4 rows)

== new caller fields (non-null)
   name    | entry |          label           |          badge          |          part           | grp | res |   inv    |    inviter    
-----------+-------+--------------------------+-------------------------+-------------------------+-----+-----+----------+---------------
 organizer | my    | cancelled_future         | creator                 |                         |     |     |          | 
 organizer | my    | inv_accepted_rejected    | creator                 |                         |     |     |          | 
 organizer | my    | inv_accepted_waiting     | creator                 |                         |     |     |          | 
 organizer | my    | inv_cancelled_by_org     | creator                 |                         |     |     |          | 
 organizer | my    | inv_declined             | creator                 |                         |     |     |          | 
 organizer | my    | inv_expired_cutoff       | creator                 |                         |     |     |          | 
 organizer | my    | inv_pending              | creator                 | reserve                 |     | 1   |          | 
 organizer | my    | open_full_group          | creator                 | playing                 | 1   |     |          | 
 organizer | my    | reconfirm                | creator                 | reserve                 |     | 1   |          | 
 organizer | past  | past_cancelled           | creator                 |                         |     |     |          | 
 organizer | past  | past_invite_only_invited | creator                 |                         |     |     |          | 
 organizer | past  | past_played              | creator                 | reserve_not_playing     |     | 1   |          | 
 player    | my    | cancelled_future         |                         |                         |     |     |          | 
 player    | my    | open_full_group          | playing                 | playing                 | 1   |     |          | 
 player    | my    | reconfirm                | reconfirmation_required | reconfirmation_required |     |     |          | 
 player    | past  | past_cancelled           |                         |                         |     |     |          | 
 player    | past  | past_played              | reserve_not_playing     | reserve_not_playing     |     | 2   |          | 
 reserve   | my    | open_full_group          | reserve                 | reserve                 |     | 1   |          | 
 invited   | my    | cancelled_future         | invited                 |                         |     |     | pending  | Cmp organizer
 invited   | my    | inv_accepted_waiting     |                         |                         |     |     | accepted | Cmp organizer
 invited   | my    | inv_pending              | invited                 |                         |     |     | pending  | Cmp organizer
(21 rows)

ROLLBACK
```

## Available read, SQL timing (ms, median of 15 calls, limit 20)

`:events` upcoming open events, five players each, half friendly, half level-restricted,
`Pacific/Honolulu`; no past events. "old, no filter" is the previous function on the same data.

```text
events = 100
       name       | rows | median_ms | max_ms 
------------------+------+-----------+--------
 old, no filter   |   20 |     224.9 |  248.7
 new, no filter   |   20 |     102.5 |  144.3
 new, my level    |   20 |     103.0 |  115.4
 new, today       |    3 |      59.7 |  157.9
 new, competitive |   20 |      83.1 |  105.8
 new, all three   |    1 |      29.8 |   33.9
(6 rows)

events = 500
       name       | rows | median_ms | max_ms 
------------------+------+-----------+--------
 old, no filter   |   20 |    1015.1 | 1070.3
 new, no filter   |   20 |     292.0 |  300.4
 new, my level    |   20 |     290.0 |  330.7
 new, today       |    3 |     245.2 |  280.2
 new, competitive |   20 |     171.2 |  190.9
 new, all three   |    1 |     128.6 |  142.0
(6 rows)

events = 2000
       name       | rows | median_ms | max_ms 
------------------+------+-----------+--------
 old, no filter   |   20 |    4023.6 | 4255.3
 new, no filter   |   20 |    1029.7 | 1098.6
 new, my level    |   20 |    1006.8 | 1102.7
 new, today       |    3 |     976.8 | 1027.8
 new, competitive |   20 |     534.3 |  571.7
 new, all three   |    1 |     480.3 |  514.5
(6 rows)

```

## Release performance test (ms, 20 clients, RPC through the API)

Before (old function):

```json
{
  "dataset": {
    "events": 71,
    "notifications": 2594,
    "rating_events": 32,
    "groups": 71,
    "players": 16
  },
  "available": {
    "samples": 1102,
    "errors": 0,
    "errorRate": 0,
    "p50": 196.36929200000304,
    "p95": 637.0679999999993,
    "p99": 928.4615409999997,
    "max": 1160.9868750000023
  },
  "my": {
    "samples": 1480,
    "errors": 0,
    "errorRate": 0,
    "p50": 286.37008400000923,
    "p95": 833.7586670000001,
    "p99": 1059.3027090000014,
    "max": 1360.8351660000044
  },
  "home": {
    "samples": 1791,
    "errors": 0,
    "errorRate": 0,
    "p50": 523.7595000000001,
    "p95": 1724.3352090000008,
    "p99": 2833.6279159999976,
    "max": 4184.645540999998
  }
}
```

After (new function):

```json
{
  "dataset": {
    "events": 71,
    "notifications": 2594,
    "rating_events": 32,
    "groups": 71,
    "players": 16
  },
  "available": {
    "samples": 1028,
    "errors": 0,
    "errorRate": 0,
    "p50": 191.54720799998904,
    "p95": 617.2552080000005,
    "p99": 824.9052499999962,
    "max": 1125.3601249999992
  },
  "my": {
    "samples": 1385,
    "errors": 0,
    "errorRate": 0,
    "p50": 274.4685000000027,
    "p95": 864.517875000005,
    "p99": 1109.5108330000003,
    "max": 1571.9670419999966
  },
  "home": {
    "samples": 1681,
    "errors": 0,
    "errorRate": 0,
    "p50": 526.981375000003,
    "p95": 1779.0094580000004,
    "p99": 2884.3269590000127,
    "max": 4117.454834000004
  }
}
```

No index added: every read is faster than before or within run-to-run noise.

Observation: `available` still runs `can_read_match_event`, the counts and the caller readers on
every event, past ones too, before the status and start checks (unchanged from the old function).
Moving those checks into `candidates` is the next gain if history grows.
