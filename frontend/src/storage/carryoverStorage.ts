import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@smart_manager/last_leftover_review';

export function loadLeftoverReview() {
  return AsyncStorage.getItem(KEY);
}

export function saveLeftoverReview(day: string) {
  return AsyncStorage.setItem(KEY, day);
}
