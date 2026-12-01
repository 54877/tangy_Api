import { supabase } from "../../config/supabase";

export const deleteCourseFile = async (
  bucketName: string,
  fileNames: string | string[],
) => {
  const paths = Array.isArray(fileNames) ? fileNames : [fileNames];
  const { error } = await supabase.storage.from(bucketName).remove(paths);

  if (error) {
    throw error;
  }
};
