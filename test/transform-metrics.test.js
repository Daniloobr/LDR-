import test from 'node:test';
import assert from 'node:assert/strict';
import { transform } from '../transform.js';
import { validate } from '../schema.js';

test('preserva medições disponíveis sem preencher lacunas', () => {
  const data=transform({start:'2025-01-01',today:'2025-01-02',zone:'UTC',at:'2025-01-02T12:00:00Z',
    summaries:[{calendarDate:'2025-01-01',restingHeartRate:52,trainingReadinessScore:72,strain:0}],
    activities:[{activityId:1,startTimeLocal:'2025-01-01T10:00:00',activityType:{typeKey:'cycling'},averageSpeed:5}]});
  validate(data);
  assert.deepEqual(data.days[0],{date:'2025-01-01',rest:52,ready:72,strain:0});
  assert.deepEqual(data.days[1],{date:'2025-01-02'});
  assert.equal(data.sessions[0].r.averageSpeedKmh,18);
});
