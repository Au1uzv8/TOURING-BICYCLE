(function () {
  'use strict';

  window.BIKE_CONFIG = {
    SHEET_ID: '18pBEYhG3DxLOx5iX8oXKdhT_NeGJsFrmuKXAGWNm5Cc',
    GID: '868748224',
    SHEET_NAME: 'Ride',
    RANGE: 'A1:R',
    AUTO_REFRESH_MS: 5 * 60 * 1000,
    OUTLIER_DISTANCE_KM: 200,
    MAX_REASONABLE_DISTANCE_KM: 200,

    columns: [
      'Ride_ID', 'Year', 'Date', 'Day', 'Trip Name', 'Trip Status',
      'Lodge Type', 'Lodge', 'Amphoe', 'Province', 'Region', 'Country',
      'Continents', 'Distance', 'Altitude', 'Lat/Long', 'Cycling Type', 'Remark'
    ],

    dims: {
      year: { labelKey: 'fieldYear', sort: 'yearAsc' },
      status: { labelKey: 'fieldStatus', sort: 'statusOrder' },
      trip: { labelKey: 'fieldTrip', sort: 'tripDateDesc' },
      province: { labelKey: 'fieldProvince', sort: 'countDesc' },
      region: { labelKey: 'fieldRegion', sort: 'countDesc' },
      country: { labelKey: 'fieldCountry', sort: 'countDesc' },
      amphoe: { labelKey: 'fieldAmphoe', sort: 'countDesc' },
      cycling: { labelKey: 'fieldCycling', sort: 'countDesc' },
      lodge: { labelKey: 'fieldLodge', sort: 'countDesc' }
    },

    extraFilterFields: ['province', 'region', 'country', 'cycling', 'lodge'],

    measures: {
      distance: { labelKey: 'measureDistance', kind: 'decimal' },
      altitude: { labelKey: 'measureAltitude', kind: 'integer' },
      days: { labelKey: 'measureDays', kind: 'integer' },
      trips: { labelKey: 'measureTrips', kind: 'integer' }
    },

    defaults: {
      pivotRows: 'year',
      pivotCols: 'status',
      pivotMeasures: ['distance', 'altitude', 'days', 'trips']
    },

    statusCodes: {
      'ปั่นแล้ว': 'done',
      'แผนปั่น': 'plan'
    },

    statusByCode: {
      done: 'ปั่นแล้ว',
      plan: 'แผนปั่น'
    }
  };
})();
