/**
 * Documento de salida `/s/`. Lee el modo de forma síncrona y pinta una sola vez. Sin enlaces,
 * botones, foco ni red. El HTML estático es neutro (camuflado): la marca solo aparece si el
 * modo guardado es `transparent`.
 */
import { browserStorage, readAppearance } from '../appearance/appearance';
import { exitView } from './view';
import './exit.css';

const view = exitView(readAppearance(browserStorage()));
document.title = view.title;
document.querySelector('meta[name="theme-color"]')?.setAttribute('content', view.themeColor);

const main = document.getElementById('exit');
if (main !== null) {
  main.className = view.className;
  const image = document.createElement('img');
  image.src = view.image;
  image.alt = '';
  image.width = 96;
  image.height = 96;
  image.className = 'exit__image';
  main.append(image);
  if (view.message !== null) {
    const text = document.createElement('p');
    text.className = 'exit__message';
    text.textContent = view.message;
    main.append(text);
  }
}
