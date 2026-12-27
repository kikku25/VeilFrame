import './ui/styles.css';
import { mountApp } from './ui/app';

const root = document.getElementById('app');
if (root === null) {
  throw new Error('Could not find #app mount element.');
}

mountApp(root);
