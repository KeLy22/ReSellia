const assert = require('assert');
const mongoose = require('mongoose');
const bangladeshAddressData = require('../../shared/bangladesh-addresses.json');
const ShippingAddress = require('../models/ShippingAddress');
const { validateBangladeshAddress } = require('../utils/bangladeshAddress');

const divisions = bangladeshAddressData.divisions;
const districts = divisions.flatMap((division) => division.districts);
const places = districts.flatMap((district) => district.places);
const postalPlaces = districts.flatMap((district) => district.postalPlaces);
const postalAreas = postalPlaces.flatMap((place) => place.areas);

assert.strictEqual(divisions.length, 8, 'The dataset must include all 8 divisions.');
assert.deepStrictEqual(
  divisions.map((division) => division.name).sort(),
  ['Barishal', 'Chattogram', 'Dhaka', 'Khulna', 'Mymensingh', 'Rajshahi', 'Rangpur', 'Sylhet'].sort()
);
assert.strictEqual(districts.length, 64, 'The dataset must include all 64 districts.');
assert.ok(districts.every((district) => Array.isArray(district.places)), 'Every district must have a place options array.');
assert.strictEqual(places.filter((place) => !place.endsWith('City Corporation')).length, 495);
assert.ok(districts.every((district) => Array.isArray(district.postalPlaces)), 'Every district must have postal location options.');
assert.ok(postalPlaces.every((place) => Array.isArray(place.areas)), 'Every postal location must have post-office options.');
assert.strictEqual(postalAreas.length, 1349, 'The dataset must include all 1,349 post-office postcode mappings.');
assert.strictEqual(new Set(postalAreas.map((area) => area.postalCode)).size, 1349);

const addressWithoutPostalCode = new ShippingAddress({
  user_id: new mongoose.Types.ObjectId(),
  full_name: 'Test Buyer',
  phone: '01700000000',
  address_line_1: 'House 1, Road 1',
  city: 'Savar',
  district: 'Dhaka',
  state: 'Dhaka',
  country: 'Bangladesh',
});
assert.strictEqual(addressWithoutPostalCode.postal_code, null, 'Postal code must not be auto-filled.');

assert.deepStrictEqual(
  validateBangladeshAddress({
    state: 'Dhaka',
    district: 'Dhaka',
    city: 'Gulshan',
    postal_area: 'Gulshan Model Town',
    postal_code: '1212',
    country: 'Bangladesh',
  }),
  {
    division: 'Dhaka',
    district: 'Dhaka',
    city: 'Gulshan',
    postal_area: 'Gulshan Model Town',
    postal_code: '1212',
    country: 'Bangladesh',
  }
);

assert.match(
  validateBangladeshAddress({
    state: 'Dhaka',
    district: 'Dhaka',
    city: 'Gulshan',
    postal_area: 'Gulshan Model Town',
    postal_code: '1213',
    country: 'Bangladesh',
  }).error,
  /does not match the selected Area/
);

assert.match(
  validateBangladeshAddress({
    state: 'Dhaka',
    district: 'Sylhet',
    city: 'Sylhet Sadar',
    postal_area: 'Sylhet Sadar',
    postal_code: '3100',
    country: 'Bangladesh',
  }).error,
  /belongs to the selected Division/
);

assert.match(
  validateBangladeshAddress({
    state: 'Sylhet',
    district: 'Sylhet',
    city: 'Gulshan',
    postal_area: 'Gulshan Model Town',
    postal_code: '1212',
    country: 'Bangladesh',
  }).error,
  /belongs to the selected District/
);

assert.match(
  validateBangladeshAddress({
    state: '',
    district: '',
    city: '',
    postal_area: '',
    postal_code: '',
    country: 'Bangladesh',
  }).error,
  /select a Division/
);

assert.strictEqual(
  validateBangladeshAddress({
    state: 'Sylhet',
    district: 'Sylhet',
    city: 'Sylhet Sadar',
    postal_area: 'Sylhet Sadar',
    postal_code: '3100',
    country: 'Bangladesh',
  }).postal_code,
  '3100'
);

console.log('Bangladesh checkout address validation tests passed.');
