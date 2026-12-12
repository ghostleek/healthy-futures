# Health indicator limits: evidence

10 December 2026 · Backs the admission rules in `assess_goal` and `assess_indicator`

This demo uses fictional play chips and gives no medical advice. The limits below decide which illustrative goals may be listed. They are deliberately conservative: a goal should be something a healthy adult can reach in the stated time without doing anything unsafe.

## What is enforced

| Indicator | Most change allowed | Shortest | Longest | Example goal | Clinician-guided |
| --- | --- | --- | --- | --- | --- |
| Weight loss | 10% of starting weight, never below BMI 18.5; starting BMI of 23.0 or more | 1 week per kg | not capped yet | 7.5% of weight at 0.5 kg a week | no |
| Weekly physical activity | +300 minutes a week | 4 weeks, and 1 week per 30 minutes added | 26 weeks | +60 minutes a week in 8 weeks | no |
| Systolic blood pressure | 10 mmHg | 8 weeks | 26 weeks | 5 mmHg in 8 weeks | yes |
| LDL cholesterol | 1.0 mmol/L | 6 weeks | 26 weeks | 0.5 mmol/L in 12 weeks | yes |

The database is the authority. `open_market` and `open_indicator_market` re-run the assessment inside the listing transaction, so a direct RPC call cannot skip it. The form reads the same verdict before showing the preview.

## Reasoning by indicator

### Weight loss

- Pace: NICE advises losing at most 0.5 to 1 kg a week [1]. SingHealth gives the same range and notes that benefits start at about 5% of body weight [2]. The 1 kg a week cap and the 0.5 kg a week example follow from these.
- Entry threshold: a WHO expert consultation set 23.0 and 27.5 as public-health action points for Asian populations [3]. Singapore's HealthHub uses 18.5 to 22.9 as the low-risk band and 23.0 to 27.4 as moderate risk [4]. Weight-loss goals are therefore open only from a BMI of 23.0, and never to a target below 18.5.
- Product rule, not from a source: the 10% ceiling per goal.

### Weekly physical activity

- Ceiling: WHO recommends 150 to 300 minutes of moderate activity a week for adults [5]. Adding 300 minutes takes an inactive adult to the top of that band, so larger additions are refused.
- Pace: the ACSM position stand recommends gradual progression of exercise volume to limit injury risk and keep people adhering [6]. It gives no single weekly number in its abstract.
- Product rules, not from a source: at most 30 added minutes a week per week of the goal, and a 4-week floor.
- Why the example is modest: in Singapore's TRIPPA trial of 800 employees, a tracker alone added about 16 minutes of moderate-to-vigorous activity a week at 12 months, and the cash-incentive group fell back once payments stopped [7]. The changes in that trial were tens of minutes a week, not hundreds.

### Systolic blood pressure

- Size: in the DASH trial, 8 weeks on the combination diet lowered systolic pressure by 5.5 mmHg more than the control diet [8], and by 11.4 mmHg in participants with hypertension [9]. The ACC/AHA prevention guideline lists about 5 to 8 mmHg for aerobic activity and about 4 mmHg for moderating alcohol in people with hypertension. In people without it the listed effects are smaller: about 2 to 4 mmHg for aerobic activity and about 3 mmHg for alcohol [10].
- Product rules: a 10 mmHg ceiling, which sits inside the range seen for a single lifestyle change in hypertension; an 8-week floor, which matches the DASH intervention period.
- Safety: baseline readings are not collected, so the app cannot tell whether a decrease is appropriate. Listing needs the clinician-guided attestation, and the form tells people not to start, stop or change medication for a goal.

### LDL cholesterol

- Timing: the 2018 AHA/ACC guideline has lipids rechecked 4 to 12 weeks after starting a statin or adjusting its dose, then every 3 to 12 months [11][12]. That is a monitoring interval, not the earliest point at which a test can show a change.
- Diet: a 6-month randomised trial of 351 people found that dietary-portfolio advice lowered LDL cholesterol more than low-saturated-fat advice [13].
- Product rules: a 6-week floor, chosen to sit inside that monitoring interval; a 1.0 mmol/L ceiling; a 0.5 mmol/L example. The ceiling is a judgement and needs clinical review. I could not open the trial's abstract to confirm its effect size, so no percentage is quoted here.

### All indicators

- Product rule: 26 weeks at most for the three non-weight indicators. Weight has no ceiling yet.

## Not in this change

Waist circumference, daily steps, resting heart rate and HbA1c are sensible next indicators. None has been added because its limits have not been sourced and checked yet.

## Known gaps

- No limit depends on a person's starting value except weight. A 10 mmHg decrease is treated the same at any baseline.
- Thresholds mix Singapore, UK, US and WHO sources.
- Incentive effects may not last. In TRIPPA the activity gain from cash incentives did not persist once payments stopped [7]. In two deposit-contract weight-loss trials, the weight lost during the programme was not fully kept afterwards [14][15].

## References

1. NICE. Obesity: identification, assessment and management (CG189), information for the public. https://www.nice.org.uk/guidance/cg189/ifp/chapter/How-much-weight-should-you-lose
2. SingHealth HealthXchange. How much weight to lose and how to lose it. https://www.healthxchange.sg/how-to-prevent/weight-management/how-much-weight-to-lose-and-how-to-lose-it
3. WHO Expert Consultation. Appropriate body-mass index for Asian populations and its implications for policy and intervention strategies. Lancet 2004;363:157–63. https://pubmed.ncbi.nlm.nih.gov/14726171/
4. HealthHub Singapore. BMI and health risk. https://ch-api.healthhub.sg/api/public/content/6d1a07d7ee9644a7bd165a0ee656f1da
5. Bull FC, et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. Br J Sports Med 2020;54:1451–62. https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/
6. Garber CE, et al. Quantity and quality of exercise for developing and maintaining cardiorespiratory, musculoskeletal, and neuromotor fitness in apparently healthy adults. Med Sci Sports Exerc 2011;43:1334–59. https://pubmed.ncbi.nlm.nih.gov/21694556/
7. Finkelstein EA, et al. Effectiveness of activity trackers with and without incentives to increase physical activity (TRIPPA). Lancet Diabetes Endocrinol 2016;4:983–95. https://doi.org/10.1016/S2213-8587(16)30284-4
8. Appel LJ, et al. A clinical trial of the effects of dietary patterns on blood pressure. N Engl J Med 1997;336:1117–24. https://pubmed.ncbi.nlm.nih.gov/9099655/
9. Svetkey LP, et al. Effects of dietary patterns on blood pressure: subgroup analysis of the DASH trial. Arch Intern Med 1999;159:285–93. https://jamanetwork.com/journals/jamainternalmedicine/article-abstract/414643
10. Arnett DK, et al. 2019 ACC/AHA guideline on the primary prevention of cardiovascular disease, table 7. Circulation 2019;140:e563–95. https://pmc.ncbi.nlm.nih.gov/articles/PMC8351755/table/T7
11. Grundy SM, et al. 2018 AHA/ACC guideline on the management of blood cholesterol. Circulation 2019;139:e1082–143. https://doi.org/10.1161/CIR.0000000000000625
12. Cholesterol management: ACC/AHA updates guideline. Am Fam Physician 2019;99:589–91. https://www.aafp.org/pubs/afp/issues/2019/0501/p589.html
13. Jenkins DJA, et al. Effect of a dietary portfolio of cholesterol-lowering foods given at 2 levels of intensity of dietary advice on serum lipids in hyperlipidemia. JAMA 2011;306:831–9. https://pubmed.ncbi.nlm.nih.gov/21862744/
14. Volpp KG, et al. Financial incentive-based approaches for weight loss: a randomized trial. JAMA 2008;300:2631–7. https://pmc.ncbi.nlm.nih.gov/articles/PMC3583583/
15. John LK, et al. Financial incentives for extended weight loss: a randomized, controlled trial. J Gen Intern Med 2011;26:621–6. https://pmc.ncbi.nlm.nih.gov/articles/PMC3101962/
