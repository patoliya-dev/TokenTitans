import { AppError, messages } from '../errors.js';
import { categoryName, parseId } from '../validation.js';

export function categoryService({ categories, todos }) {
  return {
    create(body) {
      const name = categoryName(body.name);
      // SQLite NOCASE only covers ASCII. Upper case merges σ and ς, which toLowerCase() alone keeps
      // apart; lowering first also matches ẞ with ß.
      const nameKey = name.toLowerCase().toUpperCase();
      if (categories.nameTaken(nameKey)) throw new AppError(409, messages.categoryExists);
      return categories.insert(name, nameKey);
    },
    list: () => categories.list(),
    remove(rawId) {
      const id = parseId(rawId);
      if (id === null || !categories.exists(id)) {
        throw new AppError(404, messages.categoryNotFound);
      }
      if (todos.usesCategory(id)) throw new AppError(409, messages.categoryInUse);
      categories.remove(id);
    },
  };
}
