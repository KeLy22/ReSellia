const bangladeshAddressData = require('../../shared/bangladesh-addresses.json');

const normalize = (value) => (
  typeof value === 'string' ? value.trim().toLocaleLowerCase('en-US') : ''
);

const validateBangladeshAddress = ({ state, district, city, postal_area, postal_code, country }) => {
  if (!normalize(country)) {
    return { error: 'Please provide a delivery country.' };
  }
  if (normalize(country) !== 'bangladesh') {
    return { error: 'Delivery country must be Bangladesh.' };
  }
  if (!normalize(state)) {
    return { error: 'Please select a Division.' };
  }

  const division = bangladeshAddressData.divisions.find(
    (item) => normalize(item.name) === normalize(state)
  );
  if (!division) {
    return { error: 'Select a valid Bangladesh Division.' };
  }
  if (!normalize(district)) {
    return { error: 'Please select a District.' };
  }

  const selectedDistrict = division.districts.find(
    (item) => normalize(item.name) === normalize(district)
  );
  if (!selectedDistrict) {
    return { error: 'Select a District that belongs to the selected Division.' };
  }
  if (!normalize(city)) {
    return { error: 'Please select an Upazila, Thana, or City.' };
  }

  const selectedPlace = selectedDistrict.postalPlaces.find(
    (place) => normalize(place.name) === normalize(city)
  );
  if (!selectedPlace) {
    return { error: 'Select an Upazila, Thana, or City that belongs to the selected District.' };
  }

  if (!normalize(postal_area)) {
    return { error: 'Please select an Area / Post Office.' };
  }

  const selectedArea = selectedPlace.areas.find(
    (area) => normalize(area.name) === normalize(postal_area)
  );
  if (!selectedArea) {
    return { error: 'Select an Area / Post Office that belongs to the selected Upazila, Thana, or City.' };
  }
  if (!normalize(postal_code)) {
    return { error: 'The selected Area / Post Office has no Postal Code.' };
  }
  if (String(postal_code).trim() !== selectedArea.postalCode) {
    return { error: 'The Postal Code does not match the selected Area / Post Office.' };
  }

  return {
    division: division.name,
    district: selectedDistrict.name,
    city: selectedPlace.name,
    postal_area: selectedArea.name,
    postal_code: selectedArea.postalCode,
    country: 'Bangladesh',
  };
};

module.exports = { validateBangladeshAddress };
