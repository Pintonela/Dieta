import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBodyAssessment, calculateEnergyExpenditure, ACTIVITY_LEVELS, getSkinfoldSites } from '../body-assessment-engine.mjs';

test('Navy/DoD male estimate works with only its own minimum measurements', () => {
  const result = calculateBodyAssessment({method:'navy',sex:'male',height:175.26,abdomen:124.46,neck:40.64,weight:80});
  assert.equal(result.status,'calculated');
  assert.ok(Math.abs(result.bf - 38.6) < 0.2);
  assert.equal(result.fatMass,30.9);
  assert.equal(result.leanMass,49.1);
});

test('Navy/DoD female estimate requires natural waist, hip, neck and height', () => {
  const result = calculateBodyAssessment({method:'navy',sex:'female',height:162.56,waist:106.68,hip:111.76,neck:38.1});
  assert.equal(result.status,'calculated');
  assert.ok(Math.abs(result.bf - 47.3) < 0.2);
  assert.equal(result.fatMass,null);
});

test('Army WHtR works independently and never pretends to be body-fat percentage', () => {
  const result = calculateBodyAssessment({method:'army',height:175,armyWaist1:96.25,armyWaist2:96.25,armyWaist3:96.25});
  assert.equal(result.status,'calculated');
  assert.equal(result.whtr,0.55);
  assert.equal(result.bf,null);
  assert.match(result.message,/não percentual de gordura/i);
});

test('Army WHtR does not calculate from only one waist reading', () => {
  const result = calculateBodyAssessment({method:'army',height:175,armyWaist1:96.25});
  assert.equal(result.status,'missing');
  assert.equal(result.whtr,null);
});

test('Jackson-Pollock 3-site male estimate uses only the selected three sites, age and category', () => {
  const result = calculateBodyAssessment({method:'jp3',sex:'male',age:30,chest:12,abdomenFold:20,thigh:18});
  assert.equal(result.status,'calculated');
  assert.ok(result.bf > 0 && result.bf < 75);
});

test('Jackson-Pollock 7-site female estimate uses seven folds, age and category', () => {
  const result = calculateBodyAssessment({method:'jp7',sex:'female',age:30,chest:12,midaxillary:10,triceps:18,subscapular:15,abdomenFold:20,suprailiac:16,thigh:22});
  assert.equal(result.status,'calculated');
  assert.ok(result.bf > 0 && result.bf < 75);
});

test('manual/DXA percentage is independent from circumference and skinfold fields', () => {
  const result = calculateBodyAssessment({method:'manual',manualBf:18.5,manualSource:'dxa',weight:80});
  assert.equal(result.status,'calculated');
  assert.equal(result.bf,18.5);
  assert.equal(result.fatMass,14.8);
  assert.equal(result.leanMass,65.2);
});

test('incomplete selected method does not force unrelated fields or create an estimate', () => {
  const result = calculateBodyAssessment({method:'navy',sex:'male',weight:80});
  assert.equal(result.status,'missing');
  assert.equal(result.bf,null);
  assert.equal(result.whtr,null);
});


test('Mifflin–St Jeor calculates male TMB and moderate GET', () => {
  const result = calculateEnergyExpenditure({sex:'male',age:30,weight:80,height:175,activityLevel:'moderate'});
  assert.equal(result.status,'calculated');
  assert.equal(result.method,'mifflin-st-jeor');
  assert.equal(result.tmb,1749);
  assert.equal(result.get,2711);
  assert.equal(result.activityFactor,1.55);
});

test('Mifflin–St Jeor calculates female TMB and sedentary GET', () => {
  const result = calculateEnergyExpenditure({sex:'female',age:30,weight:60,height:165,activityLevel:'sedentary'});
  assert.equal(result.status,'calculated');
  assert.equal(result.tmb,1320);
  assert.equal(result.get,1584);
});

test('energy estimate remains optional when a required input is absent', () => {
  const result = calculateEnergyExpenditure({sex:'male',age:30,weight:80,height:175});
  assert.equal(result.status,'missing');
  assert.equal(result.tmb,null);
  assert.equal(result.get,null);
});

test('energy estimate rejects ages outside the adult equation range', () => {
  const result = calculateEnergyExpenditure({sex:'male',age:17,weight:80,height:175,activityLevel:'moderate'});
  assert.equal(result.status,'missing');
});

test('all six activity factors are explicit and ordered', () => {
  assert.deepEqual(Object.values(ACTIVITY_LEVELS).map(item => item.factor),[1.2,1.375,1.55,1.725,1.9,2]);
});

test('skinfold site selector returns only the sites required by each Pollock protocol', () => {
  assert.deepEqual(getSkinfoldSites('jp3','male'), ['chest','abdomenFold','thigh']);
  assert.deepEqual(getSkinfoldSites('jp3','female'), ['triceps','suprailiac','thigh']);
  assert.deepEqual(getSkinfoldSites('jp3',''), []);
  assert.deepEqual(getSkinfoldSites('jp7','male'), ['chest','midaxillary','triceps','subscapular','abdomenFold','suprailiac','thigh']);
  assert.deepEqual(getSkinfoldSites('jp7','female'), ['chest','midaxillary','triceps','subscapular','abdomenFold','suprailiac','thigh']);
  assert.deepEqual(getSkinfoldSites('navy','male'), []);
  assert.deepEqual(getSkinfoldSites('army','female'), []);
  assert.deepEqual(getSkinfoldSites('manual','female'), []);
});
