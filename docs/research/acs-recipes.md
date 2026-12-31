# How the nine core figures are built from Census tables

Checked on 2026-12-31 against the Census Bureau's data service
(`https://api.census.gov/data/{year}/acs/acs5`), for Wisconsin, in both periods the site
publishes: 2020-2024 (year `2024`) and 2015-2019 (year `2019`).

**Result: all nine measures are reproduced.** Every rate, every margin of error and every
base count the site stores for the state matches what these recipes give from the raw
tables, to the four decimal places the site stores (17 figures, plus income).

## The recipes

A rate is a top number divided by a bottom number. Each is one table row or several rows
added together. Rows are named by their three-digit number in the table, so `002` in table
B25003B is the Census variable `B25003B_002E` (its margin is `B25003B_002M`).

| Measure | Table | Top (rows added) | Bottom (rows added) | In words |
|---|---|---|---|---|
| `own` | B25003B | 002 | 001 | owner-occupied homes ÷ occupied homes |
| `poverty` | B17001B | 002 | 001 | people below the poverty level ÷ people whose status is known |
| `childpov` | B17020B | 003, 004, 005 | 003, 004, 005, 011, 012, 013 | children under 18 below the poverty level ÷ all children under 18 |
| `bachelors` | C15002B | 006, 011 | 001 | men and women 25 and over with a bachelor's degree or higher ÷ everyone 25 and over |
| `nodiploma` | C15002B | 003, 008 | 001 | men and women 25 and over with less than a high school diploma ÷ everyone 25 and over |
| `uninsured` | C27001B | 004, 007, 010 | 001 | people with no health insurance, three age bands ÷ everyone |
| `nobroadband` | B28009B | 003, 005, 006 | 001 | dial-up only, no subscription, or no computer ÷ everyone in households |
| `unemployed` | C23002B | 008, 013, 021, 026 | 007, 008, 012, 013, 020, 021, 025, 026 | unemployed ÷ employed plus unemployed (civilians 16 and over) |
| `income` | B19013B | 001 | none | the published median, used as it is; not a rate |

The base count the site shows (`n`) is the bottom number.

## The margin of error

The Census Bureau publishes a margin for each row, not for a rate. Two standard Census
formulas give the rest:

1. **Rows added together:** the margin of the sum is the square root of the sum of each
   row's margin squared.
2. **A rate (top ÷ bottom, where the top is part of the bottom):**
   `sqrt(topMargin² − rate² × bottomMargin²) ÷ bottom`. If the value under the square root
   is negative, the Census Bureau's rule is to add instead of subtract.

`income` uses the published margin unchanged.

## Two things that are easy to get wrong

- **Unemployment's bottom number.** Adding the four "civilian labor force" subtotals gives
  the same count (159,723) but a margin of 0.0069. The site stores 0.0068, which is what
  you get by adding the eight employed and unemployed rows. The recipe above is the
  site's.
- **Income has no earlier period on the site.** The Census Bureau publishes a 2015-2019
  median (31,351 dollars), but in 2019 dollars. The site shows no prior figure, so none is
  compared.

## The numbers, side by side

Output of the check, state of Wisconsin. `v` is the rate, `m` the margin, `n` the base.

```
own         2024 | census v=0.2727 m=0.0091 n=134171 | site v=0.2727 m=0.0091 n=134171 | v:ok m:ok n:ok
own         2019 | census v=0.2547 m=0.0080 n=132136 | site v=0.2547 m=0.008 n=132136 | v:ok m:ok n:ok
poverty     2024 | census v=0.2731 m=0.0111 n=342189 | site v=0.2731 m=0.0111 n=342189 | v:ok m:ok n:ok
poverty     2019 | census v=0.3131 m=0.0091 n=351519 | site v=0.3131 m=0.0091 n=351519 | v:ok m:ok n:ok
childpov    2024 | census v=0.3448 m=0.0160 n=105826 | site v=0.3448 m=0.016 n=105826 | v:ok m:ok n:ok
childpov    2019 | census v=0.4102 m=0.0118 n=110275 | site v=0.4102 m=0.0118 n=110275 | v:ok m:ok n:ok
bachelors   2024 | census v=0.1670 m=0.0072 n=211971 | site v=0.167 m=0.0072 n=211971 | v:ok m:ok n:ok
bachelors   2019 | census v=0.1461 m=0.0051 n=212316 | site v=0.1461 m=0.0051 n=212316 | v:ok m:ok n:ok
nodiploma   2024 | census v=0.1348 m=0.0057 n=211971 | site v=0.1348 m=0.0057 n=211971 | v:ok m:ok n:ok
nodiploma   2019 | census v=0.1651 m=0.0051 n=212316 | site v=0.1651 m=0.0051 n=212316 | v:ok m:ok n:ok
uninsured   2024 | census v=0.0698 m=0.0041 n=346122 | site v=0.0698 m=0.0041 n=346122 | v:ok m:ok n:ok
uninsured   2019 | census v=0.0782 m=0.0041 n=355803 | site v=0.0782 m=0.0041 n=355803 | v:ok m:ok n:ok
nobroadband 2024 | census v=0.0989 m=0.0070 n=341239 | site v=0.0989 m=0.007 n=341239 | v:ok m:ok n:ok
nobroadband 2019 | census v=0.2417 m=0.0098 n=351531 | site v=0.2417 m=0.0098 n=351531 | v:ok m:ok n:ok
unemployed  2024 | census v=0.0923 m=0.0068 n=159723 | site v=0.0923 m=0.0068 n=159723 | v:ok m:ok n:ok
unemployed  2019 | census v=0.1000 m=0.0051 n=163031 | site v=0.1 m=0.0051 n=163031 | v:ok m:ok n:ok
income      2024 cell=001 | census v=43296 m=1085 | site v=43296 m=1085 | prior on site: None
```

## Not checked here

- Counties. The same recipes apply; the connector's comparison covers all 72.
- The figures for everyone, Hispanic, Asian and White residents. The site does not name
  their tables.
- The reliability flag (`q`). The site publishes it; this project does not recompute it.
