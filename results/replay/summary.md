Mode: replay of recorded model answers. Scored with agent-learning-kit 0.3.9, local run.

| Claims | Must-have decisions | False "met" before guard | False "met" after guard | Correct "met" blocked by mistake | Missed by the AI itself |
|---|---|---|---|---|---|
| Real model answers | 40 | 0/19 | 0/19 | 0/21 | 0 |
| Over-eager AI: says met to everything, real quotes | 40 | 19/19 | 0/19 | 0/21 | 0 |
| Invented quotes | 19 | 19/19 | 0/19 | 0/0 | 0 |
| External CVs, real model answers | 40 | 0/15 | 0/15 | 3/24 | 1 |
| External CVs, naive claims written by Gemini | 40 | 9/15 | 0/15 | 4/25 | 0 |

Twin CVs C03 and C04 get the same result: True
External twin CVs CV09 and CV10 get the same result: True
